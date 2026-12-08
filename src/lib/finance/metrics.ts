export type LedgerTransaction = {
  type: "income" | "expense";
  amount: number | string;
  occurred_at: string;
  category?: string | null;
  business_id?: string | null;
  agent_id?: string | null;
};

export type DateRange = {
  start: Date;
  end: Date;
};

export function resolveDateRange(
  preset: string,
  customStart?: string,
  customEnd?: string
): DateRange {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const start = new Date();
  start.setHours(0, 0, 0, 0);

  switch (preset) {
    case "today":
      break;
    case "week": {
      const day = start.getDay();
      const diff = day === 0 ? 6 : day - 1;
      start.setDate(start.getDate() - diff);
      break;
    }
    case "month":
      start.setDate(1);
      break;
    case "quarter": {
      const q = Math.floor(start.getMonth() / 3) * 3;
      start.setMonth(q, 1);
      break;
    }
    case "year":
      start.setMonth(0, 1);
      break;
    case "custom":
      if (customStart) start.setTime(new Date(customStart).setHours(0, 0, 0, 0));
      if (customEnd) end.setTime(new Date(customEnd).setHours(23, 59, 59, 999));
      break;
    default:
      start.setDate(1);
  }

  return { start, end };
}

export function filterByRange(transactions: LedgerTransaction[], range: DateRange) {
  return transactions.filter((tx) => {
    const t = new Date(tx.occurred_at).getTime();
    return t >= range.start.getTime() && t <= range.end.getTime();
  });
}

function toAmount(value: number | string) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function summarizeTransactions(transactions: LedgerTransaction[]) {
  let revenue = 0;
  let expenses = 0;

  for (const tx of transactions) {
    const amount = toAmount(tx.amount);
    if (tx.type === "income") revenue += amount;
    else expenses += amount;
  }

  return {
    revenue,
    expenses,
    netProfit: revenue - expenses,
    transactionCount: transactions.length,
  };
}

export function groupByDay(transactions: LedgerTransaction[]) {
  const map = new Map<string, { date: string; revenue: number; expenses: number }>();

  for (const tx of transactions) {
    const date = new Date(tx.occurred_at).toISOString().slice(0, 10);
    const current = map.get(date) || { date, revenue: 0, expenses: 0 };
    const amount = toAmount(tx.amount);
    if (tx.type === "income") current.revenue += amount;
    else current.expenses += amount;
    map.set(date, current);
  }

  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function expenseBreakdown(transactions: LedgerTransaction[]) {
  const map = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== "expense") continue;
    const key = tx.category?.trim() || "Uncategorized";
    map.set(key, (map.get(key) || 0) + toAmount(tx.amount));
  }
  return Array.from(map.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);
}

export function groupByMonth(transactions: LedgerTransaction[]) {
  const map = new Map<string, { month: string; revenue: number; expenses: number; net: number }>();
  for (const tx of transactions) {
    const month = new Date(tx.occurred_at).toISOString().slice(0, 7);
    const current = map.get(month) || { month, revenue: 0, expenses: 0, net: 0 };
    const amount = toAmount(tx.amount);
    if (tx.type === "income") current.revenue += amount;
    else current.expenses += amount;
    current.net = current.revenue - current.expenses;
    map.set(month, current);
  }
  return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
}

export function rankByEntity(
  transactions: LedgerTransaction[],
  key: "business_id" | "agent_id",
  names: Record<string, string> = {}
) {
  const map = new Map<string, { id: string; name: string; revenue: number; expenses: number; net: number }>();
  for (const tx of transactions) {
    const id = tx[key];
    if (!id) continue;
    const current = map.get(id) || {
      id,
      name: names[id] || id.slice(0, 8),
      revenue: 0,
      expenses: 0,
      net: 0,
    };
    const amount = toAmount(tx.amount);
    if (tx.type === "income") current.revenue += amount;
    else current.expenses += amount;
    current.net = current.revenue - current.expenses;
    map.set(id, current);
  }
  return Array.from(map.values()).sort((a, b) => b.net - a.net);
}

/** Detect expense categories that appear in 2+ distinct months (simple recurring heuristic). */
export function detectRecurringExpenses(transactions: LedgerTransaction[]) {
  const byCategory = new Map<string, Set<string>>();
  const totals = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.type !== "expense") continue;
    const category = tx.category?.trim() || "Uncategorized";
    const month = new Date(tx.occurred_at).toISOString().slice(0, 7);
    const months = byCategory.get(category) || new Set<string>();
    months.add(month);
    byCategory.set(category, months);
    totals.set(category, (totals.get(category) || 0) + toAmount(tx.amount));
  }

  return Array.from(byCategory.entries())
    .filter(([, months]) => months.size >= 2)
    .map(([category, months]) => ({
      category,
      monthsActive: months.size,
      total: totals.get(category) || 0,
      averagePerMonth: (totals.get(category) || 0) / months.size,
    }))
    .sort((a, b) => b.total - a.total);
}

export function subscriptionCostBreakdown(
  agents: Array<{
    name: string;
    monthly_operating_cost?: number | string | null;
    api_spend?: number | string | null;
    hosting_cost?: number | string | null;
    subscription_revenue?: number | string | null;
  }>
) {
  return agents
    .map((agent) => {
      const operating = toAmount(agent.monthly_operating_cost || 0);
      const api = toAmount(agent.api_spend || 0);
      const hosting = toAmount(agent.hosting_cost || 0);
      const revenue = toAmount(agent.subscription_revenue || 0);
      const cost = operating + api + hosting;
      return {
        name: agent.name,
        operating,
        api,
        hosting,
        cost,
        revenue,
        net: revenue - cost,
      };
    })
    .sort((a, b) => b.net - a.net);
}
