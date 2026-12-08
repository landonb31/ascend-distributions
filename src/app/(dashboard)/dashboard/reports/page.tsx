import { PageHeader } from "@/components/ascend/page-header";
import { loadOrgFinance } from "@/lib/finance/page-data";
import { ReportsExportButton } from "@/components/ascend/reports-export-button";
import { formatCurrency } from "@/lib/utils";

export const metadata = { title: "Reports" };

export default async function ReportsPage() {
  const data = await loadOrgFinance("year");
  if (!data) return null;

  const rows = data.transactions.map((tx) => ({
    date: new Date(tx.occurred_at).toISOString().slice(0, 10),
    type: tx.type,
    category: tx.category || "",
    amount: Number(tx.amount),
  }));

  return (
    <div className="space-y-8">
      <PageHeader
        title="Reports"
        description="Export financial reports built from trusted ledger data."
        actions={<ReportsExportButton rows={rows} />}
      />
      <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5 text-sm text-zinc-400 space-y-2">
        <p>Year-to-date revenue: <span className="text-zinc-100">{formatCurrency(data.summary.revenue)}</span></p>
        <p>Year-to-date expenses: <span className="text-zinc-100">{formatCurrency(data.summary.expenses)}</span></p>
        <p>Year-to-date net: <span className="text-zinc-100">{formatCurrency(data.summary.netProfit)}</span></p>
        <p>{data.summary.transactionCount} transactions included in this export scope.</p>
      </div>
    </div>
  );
}
