import { PageHeader } from "@/components/ascend/page-header";
import { MetricCard } from "@/components/ascend/metric-card";
import { EmptyState } from "@/components/ascend/empty-state";
import { CreateTransactionForm } from "@/components/ascend/create-transaction-form";
import { loadOrgFinance } from "@/lib/finance/page-data";
import { formatCurrency } from "@/lib/utils";

export const metadata = { title: "Expenses" };

export default async function ExpensesPage() {
  const data = await loadOrgFinance("month");
  if (!data) return null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Expenses"
        description="Spending for this month from manual entries and future integrations."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <MetricCard label="Expenses this month" value={formatCurrency(data.summary.expenses)} />
        <MetricCard
          label="Top category"
          value={data.breakdown[0]?.category || "—"}
          hint={
            data.breakdown[0]
              ? formatCurrency(data.breakdown[0].amount)
              : "No categorized expenses yet"
          }
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <CreateTransactionForm defaultType="expense" />
        {data.breakdown.length === 0 ? (
          <EmptyState title="No expenses recorded" description="Add expense transactions to see a breakdown." />
        ) : (
          <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 divide-y divide-white/[0.05]">
            {data.breakdown.map((row) => (
              <div key={row.category} className="flex justify-between px-4 py-3 text-sm">
                <p className="text-zinc-200">{row.category}</p>
                <p className="text-zinc-300">{formatCurrency(row.amount)}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
