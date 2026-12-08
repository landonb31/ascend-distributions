import { describe, expect, it } from "vitest";
import {
  detectRecurringExpenses,
  expenseBreakdown,
  filterByRange,
  groupByMonth,
  rankByEntity,
  subscriptionCostBreakdown,
  summarizeTransactions,
} from "./metrics";

describe("financial data integrity", () => {
  const txs = [
    {
      type: "income" as const,
      amount: 800,
      occurred_at: "2026-03-01T12:00:00.000Z",
      category: "services",
    },
    {
      type: "expense" as const,
      amount: 195,
      occurred_at: "2026-03-02T12:00:00.000Z",
      category: "tools",
    },
    {
      type: "income" as const,
      amount: "50.5",
      occurred_at: "2025-01-01T12:00:00.000Z",
      category: "legacy",
    },
  ];

  it("computes revenue, expenses, and net profit from ledger only", () => {
    const summary = summarizeTransactions(txs.slice(0, 2));
    expect(summary).toEqual({
      revenue: 800,
      expenses: 195,
      netProfit: 605,
      transactionCount: 2,
    });
  });

  it("ignores non-numeric amounts safely", () => {
    const summary = summarizeTransactions([
      { type: "income", amount: "abc", occurred_at: "2026-03-01T00:00:00.000Z" },
      { type: "expense", amount: 10, occurred_at: "2026-03-01T00:00:00.000Z" },
    ]);
    expect(summary.revenue).toBe(0);
    expect(summary.expenses).toBe(10);
    expect(summary.netProfit).toBe(-10);
  });

  it("filters by date range without fabricating rows", () => {
    const filtered = filterByRange(txs, {
      start: new Date("2026-03-01T00:00:00.000Z"),
      end: new Date("2026-03-31T23:59:59.999Z"),
    });
    expect(filtered).toHaveLength(2);
    expect(summarizeTransactions(filtered).netProfit).toBe(605);
  });

  it("breaks expenses down by category", () => {
    expect(expenseBreakdown(txs)).toEqual([{ category: "tools", amount: 195 }]);
  });

  it("groups monthly trends from ledger rows", () => {
    const months = groupByMonth(txs.slice(0, 2));
    expect(months).toHaveLength(1);
    expect(months[0].net).toBe(605);
  });

  it("ranks businesses by net profit", () => {
    const ranked = rankByEntity(
      [
        {
          type: "income",
          amount: 100,
          occurred_at: "2026-03-01T00:00:00.000Z",
          business_id: "b1",
        },
        {
          type: "expense",
          amount: 40,
          occurred_at: "2026-03-02T00:00:00.000Z",
          business_id: "b1",
        },
        {
          type: "income",
          amount: 20,
          occurred_at: "2026-03-03T00:00:00.000Z",
          business_id: "b2",
        },
      ],
      "business_id",
      { b1: "Alpha", b2: "Beta" }
    );
    expect(ranked[0].name).toBe("Alpha");
    expect(ranked[0].net).toBe(60);
  });

  it("detects recurring expenses across months", () => {
    const recurring = detectRecurringExpenses([
      {
        type: "expense",
        amount: 10,
        occurred_at: "2026-01-05T00:00:00.000Z",
        category: "hosting",
      },
      {
        type: "expense",
        amount: 12,
        occurred_at: "2026-02-05T00:00:00.000Z",
        category: "hosting",
      },
      {
        type: "expense",
        amount: 5,
        occurred_at: "2026-02-06T00:00:00.000Z",
        category: "one-off",
      },
    ]);
    expect(recurring).toHaveLength(1);
    expect(recurring[0].category).toBe("hosting");
    expect(recurring[0].monthsActive).toBe(2);
  });

  it("breaks down agent subscription costs without fabricating sync data", () => {
    const rows = subscriptionCostBreakdown([
      {
        name: "TradeCopilot",
        monthly_operating_cost: 0,
        api_spend: 30,
        hosting_cost: 15,
        subscription_revenue: 300,
      },
    ]);
    expect(rows[0].cost).toBe(45);
    expect(rows[0].net).toBe(255);
  });
});

