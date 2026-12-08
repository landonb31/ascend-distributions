import { createClient } from "@/lib/supabase/server";
import { resolveActiveOrganization } from "@/lib/organizations";
import {
  expenseBreakdown,
  filterByRange,
  resolveDateRange,
  summarizeTransactions,
  type LedgerTransaction,
} from "@/lib/finance/metrics";

export async function loadOrgFinance(rangePreset = "month") {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { active: org } = await resolveActiveOrganization(user.id);
  if (!org) {
    return {
      org: null,
      summary: summarizeTransactions([]),
      breakdown: [],
      transactions: [] as LedgerTransaction[],
      range: resolveDateRange(rangePreset),
    };
  }

  const { data } = await supabase
    .from("transactions")
    .select("type, amount, occurred_at, category, business_id, agent_id")
    .eq("organization_id", org.id)
    .limit(1000);

  const transactions = (data || []) as LedgerTransaction[];
  const range = resolveDateRange(rangePreset);
  const inRange = filterByRange(transactions, range);
  return {
    org,
    summary: summarizeTransactions(inRange),
    breakdown: expenseBreakdown(inRange),
    transactions: inRange,
    range,
  };
}
