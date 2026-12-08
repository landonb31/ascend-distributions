import { createHash, randomBytes } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const INVITE_TTL_DAYS = 7;

export type InviteRole = "administrator" | "manager" | "viewer";

export function hashInviteToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function generateInviteToken() {
  return randomBytes(32).toString("base64url");
}

export function inviteExpiryDate(days = INVITE_TTL_DAYS) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

export type InvitationRow = {
  id: string;
  organization_id: string;
  email: string;
  role: InviteRole;
  token_hash: string;
  invited_by: string | null;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

export async function createOrganizationInvitation(input: {
  organizationId: string;
  email: string;
  role: InviteRole;
  invitedBy: string;
}) {
  const admin = createAdminClient();
  const token = generateInviteToken();
  const tokenHash = hashInviteToken(token);
  const expiresAt = inviteExpiryDate().toISOString();
  const email = input.email.toLowerCase().trim();

  // Revoke any prior pending invites for the same email+org
  await admin
    .from("organization_invitations")
    .update({ revoked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("organization_id", input.organizationId)
    .eq("email", email)
    .is("accepted_at", null)
    .is("revoked_at", null);

  const { data, error } = await admin
    .from("organization_invitations")
    .insert({
      organization_id: input.organizationId,
      email,
      role: input.role,
      token_hash: tokenHash,
      invited_by: input.invitedBy,
      expires_at: expiresAt,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to create invitation");
  }

  return { invitation: data as InvitationRow, token };
}

export async function getInvitationByToken(token: string) {
  const admin = createAdminClient();
  const tokenHash = hashInviteToken(token);
  const { data, error } = await admin
    .from("organization_invitations")
    .select("*, organizations(id, name)")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data as
    | (InvitationRow & { organizations: { id: string; name: string } | null })
    | null;
}

export function invitationStatus(
  invite: Pick<InvitationRow, "expires_at" | "accepted_at" | "revoked_at">
): "pending" | "accepted" | "revoked" | "expired" {
  if (invite.accepted_at) return "accepted";
  if (invite.revoked_at) return "revoked";
  if (new Date(invite.expires_at).getTime() < Date.now()) return "expired";
  return "pending";
}

export async function acceptInvitation(token: string, userId: string, userEmail: string) {
  const admin = createAdminClient();
  const invite = await getInvitationByToken(token);
  if (!invite) {
    return { ok: false as const, error: "Invitation not found", status: 404 };
  }

  const status = invitationStatus(invite);
  if (status === "accepted") {
    return { ok: false as const, error: "Invitation already accepted", status: 400 };
  }
  if (status === "revoked") {
    return { ok: false as const, error: "Invitation was revoked", status: 400 };
  }
  if (status === "expired") {
    return { ok: false as const, error: "Invitation has expired", status: 400 };
  }

  if (invite.email.toLowerCase() !== userEmail.toLowerCase()) {
    return {
      ok: false as const,
      error: "Sign in with the invited email address to accept this invitation",
      status: 403,
    };
  }

  const { data: existing } = await admin
    .from("organization_members")
    .select("id")
    .eq("organization_id", invite.organization_id)
    .eq("user_id", userId)
    .maybeSingle();

  if (!existing) {
    const { error: memberError } = await admin.from("organization_members").insert({
      organization_id: invite.organization_id,
      user_id: userId,
      role: invite.role,
      invited_email: invite.email,
      invited_at: invite.created_at,
      accepted_at: new Date().toISOString(),
    });
    if (memberError) {
      return { ok: false as const, error: memberError.message, status: 500 };
    }
  }

  const { error: updateError } = await admin
    .from("organization_invitations")
    .update({
      accepted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", invite.id);

  if (updateError) {
    return { ok: false as const, error: updateError.message, status: 500 };
  }

  return {
    ok: true as const,
    organizationId: invite.organization_id,
    role: invite.role,
  };
}

/** Accept all pending invites matching a newly verified email. */
export async function acceptPendingInvitesForEmail(userId: string, email: string) {
  const admin = createAdminClient();
  const normalized = email.toLowerCase().trim();
  const { data: invites, error } = await admin
    .from("organization_invitations")
    .select("*")
    .eq("email", normalized)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString());

  if (error) throw new Error(error.message);
  if (!invites?.length) return { accepted: 0 };

  let accepted = 0;
  for (const invite of invites as InvitationRow[]) {
    const { data: existing } = await admin
      .from("organization_members")
      .select("id")
      .eq("organization_id", invite.organization_id)
      .eq("user_id", userId)
      .maybeSingle();

    if (!existing) {
      const { error: memberError } = await admin.from("organization_members").insert({
        organization_id: invite.organization_id,
        user_id: userId,
        role: invite.role,
        invited_email: invite.email,
        invited_at: invite.created_at,
        accepted_at: new Date().toISOString(),
      });
      if (memberError) continue;
    }

    await admin
      .from("organization_invitations")
      .update({
        accepted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", invite.id);
    accepted += 1;
  }

  return { accepted };
}

export async function revokeInvitation(invitationId: string, organizationId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("organization_invitations")
    .update({
      revoked_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", invitationId)
    .eq("organization_id", organizationId)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("Invitation not found or already closed");
  return data;
}
