import Link from "next/link";
import { PageHeader } from "@/components/ascend/page-header";
import { MetricCard } from "@/components/ascend/metric-card";
import { EmptyState } from "@/components/ascend/empty-state";
import { createClient } from "@/lib/supabase/server";
import { resolveActiveOrganization } from "@/lib/organizations";
import {
  detectRecurringExpenses,
  expenseBreakdown,
  filterByRange,
  groupByMonth,
  rankByEntity,
  resolveDateRange,
  subscriptionCostBreakdown,
  summarizeTransactions,
  type LedgerTransaction,
} from "@/lib/finance/metrics";
import { DATE_RANGE_PRESETS } from "@/lib/constants";
import { formatCurrency } from "@/lib/utils";

export const metadata = { title: "Profit & Loss" };

interface PageProps {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}

export default async function ProfitLossPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const rangePreset = params.range || "month";
  const range = resolveDateRange(rangePreset, params.from, params.to);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { active: org } = await resolveActiveOrganization(user.id);
  if (!org) {
    return (
      <EmptyState
        title="No organization selected"
        description="Select or create an organization to view profitability."
        actionHref="/dashboard/organization"
        actionLabel="Organization settings"
      />
    );
  }

  const [{ data: txRows }, { data: businesses }, { data: agents }] = await Promise.all([
    supabase
      .from("transactions")
      .select("type, amount, occurred_at, category, business_id, agent_id")
      .eq("organization_id", org.id)
      .limit(2000),
    supabase.from("businesses").select("id, name").eq("organization_id", org.id),
    supabase
      .from("ai_agents")
      .select(
        "id, name, monthly_operating_cost, api_spend, hosting_cost, subscription_revenue"
      )
      .eq("organization_id", org.id),
  ]);

  const all = (txRows || []) as LedgerTransaction[];
  const inRange = filterByRange(all, range);
  const summary = summarizeTransactions(inRange);
  const monthly = groupByMonth(inRange);
  const businessNames = Object.fromEntries((businesses || []).map((b) => [b.id, b.name]));
  const agentNames = Object.fromEntries((agents || []).map((a) => [a.id, a.name]));
  const businessRanks = rankByEntity(inRange, "business_id", businessNames);
  const agentRanks = rankByEntity(inRange, "agent_id", agentNames);
  const recurring = detectRecurringExpenses(all);
  const agentCosts = subscriptionCostBreakdown(agents || []);
  const expenses = expenseBreakdown(inRange);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Profit & Loss"
        description="Trends, rankings, and recurring costs calculated only from your ledger and agent cost fields."
      />

      <div className="flex flex-wrap gap-2">
        {DATE_RANGE_PRESETS.filter((preset) => preset.id !== "custom").map((preset) => (
          <Link
            key={preset.id}
            href={`/dashboard/profit-loss?range=${preset.id}`}
            className={`rounded-lg border px-3 py-1.5 text-xs ${
              rangePreset === preset.id
                ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                : "border-white/[0.08] text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {preset.label}
          </Link>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Revenue" value={formatCurrency(summary.revenue)} />
        <MetricCard label="Expenses" value={formatCurrency(summary.expenses)} />
        <MetricCard label="Net profit" value={formatCurrency(summary.netProfit)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
          <h2 className="text-sm font-medium text-zinc-200">Monthly summary</h2>
          {monthly.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-500">No transactions in this range.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {monthly.map((row) => (
                <li
                  key={row.month}
                  className="flex items-center justify-between rounded-lg border border-white/[0.06] px-3 py-2"
                >
                  <span className="text-zinc-400">{row.month}</span>
                  <span className="text-zinc-200">
                    {formatCurrency(row.revenue)} / {formatCurrency(row.expenses)} /{" "}
                    <span className={row.net >= 0 ? "text-emerald-400" : "text-rose-300"}>
                      {formatCurrency(row.net)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
          <h2 className="text-sm font-medium text-zinc-200">Expense categories</h2>
          {expenses.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-500">No expenses in this range.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {expenses.slice(0, 8).map((row) => (
                <li key={row.category} className="flex justify-between px-1 py-1">
                  <span className="text-zinc-400">{row.category}</span>
                  <span className="text-zinc-200">{formatCurrency(row.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
          <h2 className="text-sm font-medium text-zinc-200">Business performance</h2>
          {businessRanks.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-500">
              No business-linked transactions in this range.
            </p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {businessRanks.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center justify-between rounded-lg border border-white/[0.06] px-3 py-2"
                >
                  <span className="text-zinc-300">{row.name}</span>
                  <span className={row.net >= 0 ? "text-emerald-400" : "text-rose-300"}>
                    {formatCurrency(row.net)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
          <h2 className="text-sm font-medium text-zinc-200">AI agent profitability</h2>
          {agentCosts.length === 0 && agentRanks.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-500">No agents registered.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {(agentCosts.length ? agentCosts : agentRanks).map((row) => (
                <li
                  key={"id" in row ? row.id : row.name}
                  className="rounded-lg border border-white/[0.06] px-3 py-2"
                >
                  <div className="flex justify-between">
                    <span className="text-zinc-300">{row.name}</span>
                    <span className={row.net >= 0 ? "text-emerald-400" : "text-rose-300"}>
                      {formatCurrency(row.net)}
                    </span>
                  </div>
                  {"cost" in row && (
                    <p className="mt-1 text-xs text-zinc-500">
                      Cost {formatCurrency(row.cost)} · Rev {formatCurrency(row.revenue)}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
        <h2 className="text-sm font-medium text-zinc-200">Recurring expense detection</h2>
        <p className="mt-1 text-xs text-zinc-500">
          Categories with expenses in two or more distinct months (ledger heuristic).
        </p>
        {recurring.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">No recurring patterns detected yet.</p>
        ) : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {recurring.map((row) => (
              <li
                key={row.category}
                className="rounded-lg border border-white/[0.06] px-3 py-2 text-sm"
              >
                <div className="flex justify-between">
                  <span className="text-zinc-300">{row.category}</span>
                  <span className="text-zinc-200">{formatCurrency(row.averagePerMonth)}/mo avg</span>
                </div>
                <p className="text-xs text-zinc-500">
                  {row.monthsActive} months · total {formatCurrency(row.total)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
