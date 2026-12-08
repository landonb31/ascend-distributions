import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { acceptPendingInvitesForEmail } from "@/lib/invitations";
import {
  pickActiveOrganization,
  readActiveOrgCookie,
  writeActiveOrgCookie,
} from "@/lib/organizations/active-org";

export type OrganizationSummary = {
  id: string;
  name: string;
  slug: string | null;
  onboarding_completed: boolean;
  role: "owner" | "administrator" | "manager" | "viewer";
};

export async function getUserOrganizations(userId: string): Promise<OrganizationSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organization_members")
    .select("role, organizations(id, name, slug, onboarding_completed)")
    .eq("user_id", userId)
    .order("accepted_at", { ascending: true });

  if (error || !data) return [];

  return data
    .map((row) => {
      const org = Array.isArray(row.organizations) ? row.organizations[0] : row.organizations;
      if (!org) return null;
      return {
        id: org.id as string,
        name: org.name as string,
        slug: (org.slug as string | null) ?? null,
        onboarding_completed: Boolean(org.onboarding_completed),
        role: row.role as OrganizationSummary["role"],
      };
    })
    .filter(Boolean) as OrganizationSummary[];
}

/**
 * Resolve the user's active organization from a validated membership list.
 * Prefer httpOnly cookie, then optional override, then onboarded / first membership.
 * Re-persists the cookie when the selection is valid so SSR and APIs stay aligned.
 */
export async function resolveActiveOrganization(
  userId: string,
  preferredId?: string | null
): Promise<{ orgs: OrganizationSummary[]; active: OrganizationSummary | null }> {
  const orgs = await getUserOrganizations(userId);
  const cookieId = preferredId ?? (await readActiveOrgCookie());
  const active = pickActiveOrganization(orgs, cookieId);

  if (active && active.id !== cookieId) {
    try {
      await writeActiveOrgCookie(active.id);
    } catch {
      // Cookie writes can fail in some RSC contexts; membership resolution still works.
    }
  }

  return { orgs, active };
}

export async function ensureUserOrganization(userId: string, email: string, displayName: string) {
  const existing = await getUserOrganizations(userId);
  if (existing.length > 0) return existing[0];

  // Invited users: accept pending invites instead of inventing a personal org
  if (email) {
    try {
      const result = await acceptPendingInvitesForEmail(userId, email);
      if (result.accepted > 0) {
        const after = await getUserOrganizations(userId);
        if (after[0]) return after[0];
      }
    } catch {
      // Fall through to personal org bootstrap
    }
  }

  const admin = createAdminClient();
  const slug =
    `${displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${userId.slice(0, 8)}` ||
    `org-${userId.slice(0, 8)}`;

  const { data: org, error: orgError } = await admin
    .from("organizations")
    .insert({
      name: `${displayName}'s Organization`,
      slug,
      created_by: userId,
      billing_email: email,
    })
    .select("id, name, slug, onboarding_completed")
    .single();

  if (orgError || !org) {
    throw new Error(orgError?.message || "Failed to create organization");
  }

  const { error: memberError } = await admin.from("organization_members").insert({
    organization_id: org.id,
    user_id: userId,
    role: "owner",
    accepted_at: new Date().toISOString(),
  });

  if (memberError) {
    throw new Error(memberError.message);
  }

  await writeActiveOrgCookie(org.id).catch(() => undefined);

  return {
    id: org.id as string,
    name: org.name as string,
    slug: (org.slug as string | null) ?? null,
    onboarding_completed: Boolean(org.onboarding_completed),
    role: "owner" as const,
  };
}

export async function createOrganizationForUser(input: {
  userId: string;
  email: string;
  name: string;
}) {
  const name = input.name.trim();
  if (!name || name.length > 120) {
    throw new Error("Organization name must be between 1 and 120 characters");
  }

  const admin = createAdminClient();
  const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const slug = `${slugBase || "org"}-${input.userId.slice(0, 8)}-${Date.now().toString(36)}`;

  const { data: org, error: orgError } = await admin
    .from("organizations")
    .insert({
      name,
      slug,
      created_by: input.userId,
      billing_email: input.email,
      onboarding_completed: false,
    })
    .select("id, name, slug, onboarding_completed")
    .single();

  if (orgError || !org) {
    throw new Error(orgError?.message || "Failed to create organization");
  }

  const { error: memberError } = await admin.from("organization_members").insert({
    organization_id: org.id,
    user_id: input.userId,
    role: "owner",
    accepted_at: new Date().toISOString(),
  });

  if (memberError) {
    throw new Error(memberError.message);
  }

  await writeActiveOrgCookie(org.id);

  return {
    id: org.id as string,
    name: org.name as string,
    slug: (org.slug as string | null) ?? null,
    onboarding_completed: Boolean(org.onboarding_completed),
    role: "owner" as const,
  } satisfies OrganizationSummary;
}

export async function leaveOrganization(userId: string, organizationId: string) {
  const orgs = await getUserOrganizations(userId);
  const membership = orgs.find((o) => o.id === organizationId);
  if (!membership) {
    throw new Error("Organization not found or access denied");
  }

  if (membership.role === "owner") {
    const admin = createAdminClient();
    const { count, error } = await admin
      .from("organization_members")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .eq("role", "owner");
    if (error) throw new Error(error.message);
    if ((count || 0) <= 1) {
      throw new Error(
        "You are the only owner. Transfer ownership or delete the organization before leaving."
      );
    }
  }

  const supabase = await createClient();
  const { error: deleteError } = await supabase
    .from("organization_members")
    .delete()
    .eq("organization_id", organizationId)
    .eq("user_id", userId);

  if (deleteError) throw new Error(deleteError.message);

  const remaining = orgs.filter((o) => o.id !== organizationId);
  const next = pickActiveOrganization(remaining, null);
  if (next) {
    await writeActiveOrgCookie(next.id);
  } else {
    const { clearActiveOrgCookie } = await import("@/lib/organizations/active-org");
    await clearActiveOrgCookie();
  }

  return { left: organizationId, activeOrganizationId: next?.id ?? null };
}

export async function requireOrgAccess(userId: string, organizationId: string) {
  const orgs = await getUserOrganizations(userId);
  const match = orgs.find((o) => o.id === organizationId);
  if (!match) {
    throw new Error("Organization not found or access denied");
  }
  return match;
}

export async function updateOrganizationSettings(
  userId: string,
  organizationId: string,
  updates: { name?: string }
) {
  const membership = await requireOrgAccess(userId, organizationId);
  if (!["owner", "administrator"].includes(membership.role)) {
    throw new Error("Insufficient permissions");
  }

  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof updates.name === "string") {
    const name = updates.name.trim();
    if (!name || name.length > 120) {
      throw new Error("Organization name must be between 1 and 120 characters");
    }
    payload.name = name;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organizations")
    .update(payload)
    .eq("id", organizationId)
    .select("id, name, slug, onboarding_completed")
    .single();

  if (error || !data) throw new Error(error?.message || "Failed to update organization");

  return {
    id: data.id as string,
    name: data.name as string,
    slug: (data.slug as string | null) ?? null,
    onboarding_completed: Boolean(data.onboarding_completed),
    role: membership.role,
  } satisfies OrganizationSummary;
}
