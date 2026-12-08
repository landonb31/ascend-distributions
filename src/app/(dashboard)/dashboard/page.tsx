import Link from "next/link";
import { PageHeader } from "@/components/ascend/page-header";
import { MetricCard } from "@/components/ascend/metric-card";
import { EmptyState } from "@/components/ascend/empty-state";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import {
  ensureUserOrganization,
  resolveActiveOrganization,
} from "@/lib/organizations";
import {
  filterByRange,
  resolveDateRange,
  summarizeTransactions,
} from "@/lib/finance/metrics";
import { formatCurrency } from "@/lib/utils";
import { DATE_RANGE_PRESETS } from "@/lib/constants";

export const metadata = { title: "Command Center" };

interface PageProps {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}

export default async function CommandCenterPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const rangePreset = params.range || "month";
  const range = resolveDateRange(rangePreset, params.from, params.to);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("user_id", user.id)
    .maybeSingle();

  let { active: org } = await resolveActiveOrganization(user.id);
  if (!org) {
    try {
      await ensureUserOrganization(
        user.id,
        user.email || "",
        profile?.display_name || user.email?.split("@")[0] || "Operator"
      );
      ({ active: org } = await resolveActiveOrganization(user.id));
    } catch {
      org = null;
    }
  }

  if (!org) {
    return (
      <EmptyState
        title="Organization unavailable"
        description="Run the ASCEND platform migration, then refresh. Your account needs an organization before Command Center can load live metrics."
      />
    );
  }

  if (!org.onboarding_completed) {
    // Continue showing dashboard; onboarding CTA below
  }

  const [
    { data: businesses },
    { data: agents },
    { data: software },
    { data: connections },
    { data: transactions },
  ] = await Promise.all([
    supabase.from("businesses").select("id, name, is_active").eq("organization_id", org.id),
    supabase.from("ai_agents").select("id, status, monthly_operating_cost, api_spend, hosting_cost").eq("organization_id", org.id),
    supabase.from("software_applications").select("id, status").eq("organization_id", org.id),
    supabase.from("integration_connections").select("id, status, provider_id").eq("organization_id", org.id),
    supabase
      .from("transactions")
      .select("id, type, amount, occurred_at, category, business_id, agent_id, description")
      .eq("organization_id", org.id)
      .order("occurred_at", { ascending: false })
      .limit(500),
  ]);

  const txs = (transactions || []).map((t) => ({
    type: t.type as "income" | "expense",
    amount: t.amount,
    occurred_at: t.occurred_at,
    category: t.category,
    business_id: t.business_id,
    agent_id: t.agent_id,
  }));

  const inRange = filterByRange(txs, range);
  const summary = summarizeTransactions(inRange);

  const activeBusinesses = (businesses || []).filter((b) => b.is_active).length;
  const activeAgents = (agents || []).filter((a) => a.status === "active").length;
  const connectedIntegrations = (connections || []).filter((c) => c.status === "connected").length;
  const monthlyRecurring =
    (agents || []).reduce(
      (sum, a) =>
        sum +
        Number(a.monthly_operating_cost || 0) +
        Number(a.api_spend || 0) +
        Number(a.hosting_cost || 0),
      0
    );
  const apiSpend = (agents || []).reduce((sum, a) => sum + Number(a.api_spend || 0), 0);
  const recent = (transactions || []).slice(0, 8);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Command Center"
        description="Live metrics from your connected data and manual entries — never fabricated."
        actions={
          <div className="flex flex-wrap gap-2">
            {DATE_RANGE_PRESETS.filter((p) => p.id !== "custom").map((preset) => (
              <Link
                key={preset.id}
                href={`/dashboard?range=${preset.id}`}
                className={`rounded-md border px-3 py-1.5 text-xs transition-colors ${
                  rangePreset === preset.id
                    ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                    : "border-white/[0.08] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {preset.label}
              </Link>
            ))}
          </div>
        }
      />

      {!org.onboarding_completed && (
        <div className="flex flex-col gap-3 rounded-xl border border-sky-500/20 bg-sky-500/5 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-sky-200">Finish setting up ASCEND</p>
            <p className="text-xs text-zinc-500">
              Create your first business, optionally connect integrations, then configure your dashboard.
            </p>
          </div>
          <Button asChild className="bg-sky-600 hover:bg-sky-500">
            <Link href="/dashboard/onboarding">Continue onboarding</Link>
          </Button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Revenue" value={formatCurrency(summary.revenue)} hint="In selected range" />
        <MetricCard label="Expenses" value={formatCurrency(summary.expenses)} hint="In selected range" />
        <MetricCard label="Net profit" value={formatCurrency(summary.netProfit)} hint="Revenue − expenses" />
        <MetricCard
          label="Transactions"
          value={String(summary.transactionCount)}
          hint="Counted from your ledger"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Active businesses" value={String(activeBusinesses)} />
        <MetricCard label="Connected integrations" value={String(connectedIntegrations)} />
        <MetricCard label="Active AI agents" value={String(activeAgents)} />
        <MetricCard
          label="Software apps"
          value={String((software || []).length)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <MetricCard
          label="Monthly recurring agent costs"
          value={formatCurrency(monthlyRecurring)}
          hint="From agent operating + API + hosting fields"
        />
        <MetricCard
          label="API spending (agents)"
          value={formatCurrency(apiSpend)}
          hint="Entered or synced agent API spend"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-medium text-zinc-200">Recent transactions</h2>
            <Link href="/dashboard/transactions" className="text-xs text-sky-400 hover:text-sky-300">
              View all
            </Link>
          </div>
          {recent.length === 0 ? (
            <EmptyState
              title="No transactions yet"
              description="Add a manual entry or connect an integration when available."
              actionHref="/dashboard/transactions"
              actionLabel="Add transaction"
            />
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {recent.map((tx) => (
                <li key={tx.id || `${tx.occurred_at}-${tx.amount}`} className="flex items-center justify-between py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate text-zinc-200">{tx.description || tx.category || "Transaction"}</p>
                    <p className="text-xs text-zinc-500">
                      {new Date(tx.occurred_at).toLocaleDateString()} · {tx.type}
                    </p>
                  </div>
                  <p className={tx.type === "income" ? "text-emerald-400" : "text-zinc-300"}>
                    {tx.type === "income" ? "+" : "-"}
                    {formatCurrency(Number(tx.amount))}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-medium text-zinc-200">Businesses</h2>
            <Link href="/dashboard/businesses" className="text-xs text-sky-400 hover:text-sky-300">
              Manage
            </Link>
          </div>
          {(businesses || []).length === 0 ? (
            <EmptyState
              title="No businesses yet"
              description="Create a business to start tracking revenue and expenses."
              actionHref="/dashboard/businesses"
              actionLabel="Add business"
            />
          ) : (
            <ul className="space-y-2">
              {(businesses || []).slice(0, 6).map((b) => (
                <li
                  key={b.id}
                  className="flex items-center justify-between rounded-lg border border-white/[0.06] px-3 py-2.5 text-sm"
                >
                  <span className="text-zinc-200">{b.name}</span>
                  <span className="text-xs text-zinc-500">{b.is_active ? "Active" : "Inactive"}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
