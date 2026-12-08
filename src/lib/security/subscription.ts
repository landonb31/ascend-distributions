import { PLANS, type PlanConfig } from "@/lib/stripe/plans";
import type { SubscriptionPlan, SubscriptionStatus } from "@/types";
import type { SupabaseClient } from "@supabase/supabase-js";

export type UsageResource = "businesses" | "integrations" | "teamMembers" | "agents" | "software";

const ACTIVE_STATUSES: SubscriptionStatus[] = ["active", "trialing"];

/** Extended usage caps not yet fully expressed in Stripe plan marketing copy. */
const EXTENDED_LIMITS: Record<
  SubscriptionPlan,
  { agents: number | null; software: number | null }
> = {
  free: { agents: 3, software: 3 },
  starter: { agents: 3, software: 3 },
  standard: { agents: 25, software: 25 },
  pro: { agents: null, software: null },
  business: { agents: null, software: null },
  enterprise: { agents: null, software: null },
};

export function normalizePlan(plan: string | null | undefined): SubscriptionPlan {
  if (!plan) return "free";
  if (plan in PLANS) return plan as SubscriptionPlan;
  return "free";
}

export function getPlanLimits(plan: SubscriptionPlan): PlanConfig["limits"] {
  return PLANS[plan]?.limits ?? PLANS.free.limits;
}

export function usageLimitFor(plan: SubscriptionPlan, resource: UsageResource): number | null {
  if (resource === "agents") return EXTENDED_LIMITS[plan].agents;
  if (resource === "software") return EXTENDED_LIMITS[plan].software;
  return getPlanLimits(plan)[resource];
}

export function isSubscriptionActive(status: string | null | undefined) {
  return ACTIVE_STATUSES.includes((status || "active") as SubscriptionStatus);
}

/**
 * Platform access for product features (not paid entitlements).
 * Free/starter always retain access under free-tier limits.
 * Paid plans require an active/trialing Stripe status (past_due blocks).
 */
export function hasPlatformAccess(
  plan: SubscriptionPlan,
  status: string | null | undefined
) {
  if (plan === "free" || plan === "starter") return true;
  return isSubscriptionActive(status);
}

export async function getUserSubscription(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from("subscriptions")
    .select("plan, status, cancel_at_period_end, current_period_end")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  const plan = normalizePlan(data?.plan);
  const status = (data?.status || "active") as SubscriptionStatus;

  return {
    plan,
    status,
    active: hasPlatformAccess(plan, status),
    limits: getPlanLimits(plan),
    cancelAtPeriodEnd: Boolean(data?.cancel_at_period_end),
    currentPeriodEnd: data?.current_period_end as string | null,
  };
}

export async function countOrgUsage(
  supabase: SupabaseClient,
  organizationId: string,
  resource: UsageResource
) {
  const table =
    resource === "businesses"
      ? "businesses"
      : resource === "integrations"
        ? "integration_connections"
        : resource === "teamMembers"
          ? "organization_members"
          : resource === "agents"
            ? "ai_agents"
            : "software_applications";

  let query = supabase
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId);

  if (resource === "integrations") {
    query = query.eq("status", "connected");
  }

  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count || 0;
}

export function assertWithinLimit(
  currentCount: number,
  limit: number | null | undefined,
  resourceLabel: string
): { ok: true } | { ok: false; message: string } {
  if (limit === null || limit === undefined) return { ok: true };
  if (currentCount >= limit) {
    return {
      ok: false,
      message: `${resourceLabel} limit reached for your plan (${limit}). Upgrade to continue.`,
    };
  }
  return { ok: true };
}

export function planAllowsTeamInvites(plan: SubscriptionPlan) {
  const limit = usageLimitFor(plan, "teamMembers");
  return limit === null || limit > 1;
}
