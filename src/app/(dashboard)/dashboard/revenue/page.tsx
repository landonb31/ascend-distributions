import { PageHeader } from "@/components/ascend/page-header";
import { MetricCard } from "@/components/ascend/metric-card";
import { EmptyState } from "@/components/ascend/empty-state";
import { CreateTransactionForm } from "@/components/ascend/create-transaction-form";
import { loadOrgFinance } from "@/lib/finance/page-data";
import { formatCurrency } from "@/lib/utils";

export const metadata = { title: "Revenue" };

export default async function RevenuePage() {
  const data = await loadOrgFinance("month");
  if (!data) return null;

  const income = data.transactions.filter((t) => t.type === "income");

  return (
    <div className="space-y-8">
      <PageHeader
        title="Revenue"
        description="Income from your ledger for this month. Values come only from real entries."
      />
      <MetricCard label="Revenue this month" value={formatCurrency(data.summary.revenue)} />
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <CreateTransactionForm defaultType="income" />
        {income.length === 0 ? (
          <EmptyState title="No revenue recorded" description="Add income transactions to populate this view." />
        ) : (
          <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 divide-y divide-white/[0.05]">
            {income.map((tx, i) => (
              <div key={`${tx.occurred_at}-${i}`} className="flex justify-between px-4 py-3 text-sm">
                <div>
                  <p className="text-zinc-200">{tx.category || "Income"}</p>
                  <p className="text-xs text-zinc-500">{new Date(tx.occurred_at).toLocaleDateString()}</p>
                </div>
                <p className="text-emerald-400">{formatCurrency(Number(tx.amount))}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
