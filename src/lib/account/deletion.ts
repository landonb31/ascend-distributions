import { createAdminClient } from "@/lib/supabase/admin";
import { logPlatformEvent } from "@/lib/ops/events";

export type DeletionEligibility = {
  canAutoComplete: boolean;
  blockers: string[];
  ownedOrganizations: Array<{ id: string; name: string; memberCount: number }>;
  memberships: number;
  hasActivePaidSubscription: boolean;
};

export async function evaluateAccountDeletion(userId: string): Promise<DeletionEligibility> {
  const admin = createAdminClient();
  const blockers: string[] = [];

  const { data: memberships } = await admin
    .from("organization_members")
    .select("organization_id, role, organizations(id, name)")
    .eq("user_id", userId);

  const ownedOrganizations: DeletionEligibility["ownedOrganizations"] = [];

  for (const membership of memberships || []) {
    if (membership.role !== "owner") continue;
    const org = Array.isArray(membership.organizations)
      ? membership.organizations[0]
      : membership.organizations;
    if (!org) continue;

    const { count } = await admin
      .from("organization_members")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org.id);

    ownedOrganizations.push({
      id: org.id as string,
      name: org.name as string,
      memberCount: count || 0,
    });

    if ((count || 0) > 1) {
      blockers.push(
        `Sole-owner transfer required for organization "${org.name}" (${count} members).`
      );
    }
  }

  const { data: subscription } = await admin
    .from("subscriptions")
    .select("plan, status, stripe_subscription_id")
    .eq("user_id", userId)
    .maybeSingle();

  const hasActivePaidSubscription = Boolean(
    subscription &&
      subscription.plan !== "free" &&
      (subscription.status === "active" || subscription.status === "trialing") &&
      subscription.stripe_subscription_id
  );

  if (hasActivePaidSubscription) {
    blockers.push("Cancel or complete billing portal cancellation before deletion.");
  }

  return {
    canAutoComplete: blockers.length === 0,
    blockers,
    ownedOrganizations,
    memberships: (memberships || []).length,
    hasActivePaidSubscription,
  };
}

/**
 * Completes deletion only when eligibility allows.
 * Removes memberships, anonymizes profile, marks user disabled via metadata —
 * does not hard-delete auth.users (preserves audit integrity).
 */
export async function completeAccountDeletion(input: {
  requestId: string;
  userId: string;
  reviewedBy?: string;
}) {
  const admin = createAdminClient();
  const eligibility = await evaluateAccountDeletion(input.userId);

  const { data: request } = await admin
    .from("account_requests")
    .select("*")
    .eq("id", input.requestId)
    .eq("user_id", input.userId)
    .eq("request_type", "account_deletion")
    .maybeSingle();

  if (!request) throw new Error("Deletion request not found");
  if (request.status !== "pending" && request.status !== "processing") {
    throw new Error(`Deletion request is ${request.status}`);
  }

  if (!eligibility.canAutoComplete) {
    await admin
      .from("account_requests")
      .update({
        status: "pending",
        notes: eligibility.blockers.join(" "),
        updated_at: new Date().toISOString(),
        metadata: {
          ...(typeof request.metadata === "object" && request.metadata ? request.metadata : {}),
          blockers: eligibility.blockers,
          requiresAdminReview: true,
        },
      })
      .eq("id", input.requestId);

    await logPlatformEvent({
      category: "auth",
      severity: "warning",
      source: "account.deletion",
      message: "Account deletion requires administrative review",
      userId: input.userId,
      metadata: { requestId: input.requestId, blockers: eligibility.blockers.length },
    });

    return {
      completed: false,
      requiresAdminReview: true,
      blockers: eligibility.blockers,
    };
  }

  // Leave/delete sole-owned empty orgs (only owner, memberCount <= 1)
  for (const org of eligibility.ownedOrganizations) {
    if (org.memberCount > 1) continue;
    await admin.from("organization_members").delete().eq("organization_id", org.id);
    // Soft-retain org row for audit; mark billing email cleared
    await admin
      .from("organizations")
      .update({
        billing_email: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", org.id);
  }

  // Remove remaining memberships
  await admin.from("organization_members").delete().eq("user_id", input.userId);

  await admin
    .from("profiles")
    .update({
      display_name: "Deleted User",
      bio: null,
      avatar_url: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", input.userId);

  await admin.auth.admin.updateUserById(input.userId, {
    ban_duration: "876600h",
    user_metadata: { deleted: true, deleted_at: new Date().toISOString() },
  });

  await admin
    .from("account_requests")
    .update({
      status: "completed",
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      metadata: {
        completedBy: input.reviewedBy || "system",
        retention: "auth_user_banned_profile_anonymized",
      },
    })
    .eq("id", input.requestId);

  await logPlatformEvent({
    category: "auth",
    severity: "warning",
    source: "account.deletion",
    message: "Account deletion completed",
    userId: input.userId,
    metadata: { requestId: input.requestId },
  });

  return { completed: true, requiresAdminReview: false, blockers: [] as string[] };
}
