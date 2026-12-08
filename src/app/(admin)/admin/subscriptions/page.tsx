import { PageHeader } from "@/components/ascend/page-header";
import { MetricCard } from "@/components/ascend/metric-card";
import { createAdminClient } from "@/lib/supabase/admin";
import { PLANS } from "@/lib/stripe/plans";
import type { SubscriptionPlan } from "@/types";
import { formatCurrency, formatDate } from "@/lib/utils";

export const metadata = { title: "Admin — Subscriptions" };

export default async function AdminSubscriptionsPage() {
  const admin = createAdminClient();
  const { data: subscriptions } = await admin
    .from("subscriptions")
    .select(
      "user_id, plan, status, cancel_at_period_end, current_period_end, stripe_subscription_id, stripe_customer_id, updated_at, created_at"
    )
    .order("updated_at", { ascending: false })
    .limit(300);

  const rows = subscriptions || [];
  const activePaid = rows.filter(
    (s) =>
      (s.status === "active" || s.status === "trialing") &&
      s.plan !== "free" &&
      s.plan !== "starter"
  );
  const trials = rows.filter((s) => s.status === "trialing");
  const canceled = rows.filter((s) => s.status === "canceled" || s.cancel_at_period_end);
  const failed = rows.filter((s) => s.status === "past_due" || s.status === "unpaid");

  const mrr = activePaid.reduce((sum, s) => {
    const price = PLANS[s.plan as SubscriptionPlan]?.monthlyPrice;
    return sum + (price ?? 0);
  }, 0);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Subscriptions & revenue"
        description="Subscription rows from the ASCEND database. MRR uses configured plan catalog prices when available — never fabricated Stripe totals."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <MetricCard label="Active paid" value={String(activePaid.length)} />
        <MetricCard label="Trials" value={String(trials.length)} />
        <MetricCard label="Canceled / canceling" value={String(canceled.length)} />
        <MetricCard label="Failed payments" value={String(failed.length)} />
        <MetricCard label="MRR (catalog)" value={formatCurrency(mrr)} />
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-zinc-900/40">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-white/[0.08] text-left text-xs uppercase tracking-wide text-zinc-500">
              <th className="px-4 py-3 font-medium">User</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Stripe linked</th>
              <th className="px-4 py-3 font-medium">Period end</th>
              <th className="px-4 py-3 font-medium">Updated</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.user_id} className="border-b border-white/[0.05]">
                <td className="px-4 py-3 font-mono text-xs text-zinc-400">
                  {row.user_id.slice(0, 8)}…
                </td>
                <td className="px-4 py-3 text-zinc-200">{row.plan}</td>
                <td className="px-4 py-3 capitalize text-zinc-300">
                  {row.status}
                  {row.cancel_at_period_end ? " · canceling" : ""}
                </td>
                <td className="px-4 py-3 text-zinc-400">
                  {row.stripe_subscription_id || row.stripe_customer_id ? "Yes" : "No"}
                </td>
                <td className="px-4 py-3 text-zinc-500">
                  {row.current_period_end ? formatDate(row.current_period_end) : "—"}
                </td>
                <td className="px-4 py-3 text-zinc-500">
                  {formatDate(row.updated_at || row.created_at)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="px-4 py-10 text-center text-sm text-zinc-500">No subscriptions found.</p>
        )}
      </div>
    </div>
  );
}
