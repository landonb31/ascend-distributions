import { createAdminClient } from "@/lib/supabase/admin";
import { PLANS } from "@/lib/stripe/plans";
import type { SubscriptionPlan } from "@/types";

const PAID_PLANS = new Set(["standard", "starter", "pro", "business", "enterprise"]);

function monthlyPriceForPlan(plan: string) {
  const config = PLANS[plan as SubscriptionPlan];
  if (!config) return 0;
  return config.monthlyPrice ?? 0;
}

export async function loadAdminOverview() {
  const admin = createAdminClient();

  const [
    usersRes,
    orgsRes,
    subsRes,
    businessesRes,
    agentsRes,
    softwareRes,
    connectionsRes,
    txRes,
    eventsRes,
    rateLimitRes,
  ] = await Promise.all([
    admin.from("users").select("id, created_at", { count: "exact" }),
    admin.from("organizations").select("id", { count: "exact", head: true }),
    admin
      .from("subscriptions")
      .select("plan, status, cancel_at_period_end, current_period_end, stripe_subscription_id"),
    admin.from("businesses").select("id", { count: "exact", head: true }),
    admin.from("ai_agents").select("id", { count: "exact", head: true }),
    admin.from("software_applications").select("id", { count: "exact", head: true }),
    admin
      .from("integration_connections")
      .select("id, status", { count: "exact" }),
    admin.from("transactions").select("id", { count: "exact", head: true }),
    admin
      .from("platform_events")
      .select("id, category, severity, source, message, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("rate_limit_buckets")
      .select("id", { count: "exact", head: true }),
  ]);

  const subscriptions = subsRes.data || [];
  const activePaid = subscriptions.filter(
    (s) => (s.status === "active" || s.status === "trialing") && PAID_PLANS.has(s.plan)
  );
  const trials = subscriptions.filter((s) => s.status === "trialing");
  const canceled = subscriptions.filter(
    (s) => s.status === "canceled" || s.cancel_at_period_end
  );
  const failed = subscriptions.filter(
    (s) => s.status === "past_due" || s.status === "unpaid"
  );

  // Catalog MRR estimate from known plan prices (0 when prices are null/unconfigured)
  const mrr = activePaid.reduce((sum, s) => sum + monthlyPriceForPlan(s.plan), 0);
  const arr = mrr * 12;

  const connectedIntegrations = (connectionsRes.data || []).filter(
    (c) => c.status === "connected"
  ).length;

  const recentUsers = (usersRes.data || [])
    .slice()
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 8);

  return {
    counts: {
      users: usersRes.count || 0,
      organizations: orgsRes.count || 0,
      businesses: businessesRes.count || 0,
      agents: agentsRes.count || 0,
      software: softwareRes.count || 0,
      transactions: txRes.count || 0,
      integrationConnections: connectionsRes.count || 0,
      connectedIntegrations,
      rateLimitBuckets: rateLimitRes.count || 0,
    },
    revenue: {
      mrr,
      arr,
      mrrIsEstimated: true,
      activePaidSubscriptions: activePaid.length,
      trials: trials.length,
      canceled: canceled.length,
      failedPayments: failed.length,
      note:
        mrr === 0
          ? "MRR/ARR show $0 until paid plan monthly prices are configured. Counts below are from live subscription rows."
          : "MRR/ARR estimated from configured plan monthly prices × active paid subscriptions.",
    },
    recentUsers,
    recentEvents: eventsRes.data || [],
    eventsError: eventsRes.error?.message || null,
  };
}

export async function loadAdminOrganizations(search?: string) {
  const admin = createAdminClient();
  let query = admin
    .from("organizations")
    .select("id, name, slug, billing_email, onboarding_completed, created_at, created_by")
    .order("created_at", { ascending: false })
    .limit(200);

  if (search?.trim()) {
    query = query.ilike("name", `%${search.trim()}%`);
  }

  const { data: orgs, error } = await query;
  if (error) throw new Error(error.message);

  const orgIds = (orgs || []).map((o) => o.id);
  if (orgIds.length === 0) return [];

  const [members, businesses, agents, software, connections, transactions] =
    await Promise.all([
      admin
        .from("organization_members")
        .select("organization_id")
        .in("organization_id", orgIds),
      admin.from("businesses").select("organization_id").in("organization_id", orgIds),
      admin.from("ai_agents").select("organization_id").in("organization_id", orgIds),
      admin
        .from("software_applications")
        .select("organization_id")
        .in("organization_id", orgIds),
      admin
        .from("integration_connections")
        .select("organization_id, status")
        .in("organization_id", orgIds),
      admin.from("transactions").select("organization_id").in("organization_id", orgIds),
    ]);

  function countBy(rows: { organization_id: string }[] | null) {
    const map = new Map<string, number>();
    for (const row of rows || []) {
      map.set(row.organization_id, (map.get(row.organization_id) || 0) + 1);
    }
    return map;
  }

  const memberCounts = countBy(members.data);
  const businessCounts = countBy(businesses.data);
  const agentCounts = countBy(agents.data);
  const softwareCounts = countBy(software.data);
  const txCounts = countBy(transactions.data);
  const connectionCounts = new Map<string, number>();
  for (const row of connections.data || []) {
    connectionCounts.set(
      row.organization_id,
      (connectionCounts.get(row.organization_id) || 0) + 1
    );
  }

  return (orgs || []).map((org) => ({
    ...org,
    members: memberCounts.get(org.id) || 0,
    businesses: businessCounts.get(org.id) || 0,
    agents: agentCounts.get(org.id) || 0,
    software: softwareCounts.get(org.id) || 0,
    integrations: connectionCounts.get(org.id) || 0,
    transactions: txCounts.get(org.id) || 0,
  }));
}

export async function loadAdminUsers(search?: string) {
  const admin = createAdminClient();
  let query = admin
    .from("users")
    .select("id, email, role, created_at")
    .order("created_at", { ascending: false })
    .limit(300);

  if (search?.trim()) {
    query = query.ilike("email", `%${search.trim()}%`);
  }

  const { data: users, error } = await query;
  if (error) throw new Error(error.message);

  const userIds = (users || []).map((u) => u.id);
  if (userIds.length === 0) return [];

  const [{ data: profiles }, { data: subscriptions }, { data: memberships }] =
    await Promise.all([
      admin.from("profiles").select("user_id, display_name").in("user_id", userIds),
      admin
        .from("subscriptions")
        .select("user_id, plan, status, cancel_at_period_end")
        .in("user_id", userIds),
      admin
        .from("organization_members")
        .select("user_id, organization_id, role")
        .in("user_id", userIds),
    ]);

  const profileMap = new Map(profiles?.map((p) => [p.user_id, p.display_name]));
  const subMap = new Map(
    subscriptions?.map((s) => [
      s.user_id,
      {
        plan: s.plan,
        status: s.status,
        cancelAtPeriodEnd: s.cancel_at_period_end,
      },
    ])
  );
  const orgCount = new Map<string, number>();
  for (const m of memberships || []) {
    orgCount.set(m.user_id, (orgCount.get(m.user_id) || 0) + 1);
  }

  return (users || []).map((user) => ({
    id: user.id,
    email: user.email,
    role: user.role,
    createdAt: user.created_at,
    displayName: profileMap.get(user.id) || null,
    subscription: subMap.get(user.id) || { plan: "free", status: "active", cancelAtPeriodEnd: false },
    organizationCount: orgCount.get(user.id) || 0,
  }));
}
