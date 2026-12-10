export interface FinancialReportRow {
  date: string;
  type: string;
  category: string;
  amount: number;
}

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Escapes a CSV cell and neutralizes spreadsheet formula injection (OWASP CSV Injection).
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe =
    typeof value === "string" && FORMULA_PREFIX.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function buildFinancialReportCsv(rows: FinancialReportRow[]): string {
  const header = "date,type,category,amount";
  const lines = rows.map((r) =>
    [
      escapeCsvCell(r.date),
      escapeCsvCell(r.type),
      escapeCsvCell(r.category),
      escapeCsvCell(r.amount),
    ].join(",")
  );
  return [header, ...lines].join("\n");
}
