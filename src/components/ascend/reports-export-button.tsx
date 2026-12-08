"use client";

import { Button } from "@/components/ui/button";

export function ReportsExportButton({
  rows,
}: {
  rows: { date: string; type: string; category: string; amount: number }[];
}) {
  function exportCsv() {
    const header = "date,type,category,amount\n";
    const body = rows
      .map((r) => `${r.date},${r.type},"${r.category.replaceAll('"', '""')}",${r.amount}`)
      .join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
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
