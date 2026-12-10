import { describe, expect, it } from "vitest";
import { buildFinancialReportCsv, escapeCsvCell } from "./csv";

describe("CSV report export", () => {
  it("neutralizes spreadsheet formula prefixes on string cells", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+1+2")).toBe("'+1+2");
    expect(escapeCsvCell("-10")).toBe("'-10");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
  });

  it("preserves negative numeric values without formula prefix", () => {
    expect(escapeCsvCell(-42.5)).toBe("-42.5");
  });

  it("escapes commas, quotes, and newlines properly", () => {
    expect(escapeCsvCell('Hosting, "Primary"')).toBe('"Hosting, ""Primary"""');
    const csv = buildFinancialReportCsv([
      { date: "2026-12-10", type: "income", category: "=HYPERLINK(1)", amount: 250 },
    ]);
    expect(csv).toBe("date,type,category,amount\n2026-12-10,income,'=HYPERLINK(1),250");
  });
});
