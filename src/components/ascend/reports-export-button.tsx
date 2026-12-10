"use client";

import { Button } from "@/components/ui/button";
import { buildFinancialReportCsv, type FinancialReportRow } from "@/lib/finance/csv";

export function ReportsExportButton({ rows }: { rows: FinancialReportRow[] }) {
  function exportCsv() {
    const csv = buildFinancialReportCsv(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ascend-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Button onClick={exportCsv} className="bg-sky-600 hover:bg-sky-500">
      Export CSV
    </Button>
  );
}
