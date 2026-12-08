import Link from "next/link";
import { PageHeader } from "@/components/ascend/page-header";
import { MetricCard } from "@/components/ascend/metric-card";
import { loadAdminOverview } from "@/lib/admin/platform-metrics";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Admin Overview" };

export default async function AdminDashboardPage() {
  const overview = await loadAdminOverview();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Platform Administration"
        description="ASCEND Systems LLC — customer, revenue, usage, and health overview. Metrics come from live database rows only."
        actions={
          <Button asChild variant="outline" className="border-white/10">
            <Link href="/admin/system">System health</Link>
          </Button>
        }
      />

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-zinc-300">Customers</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Registered users" value={formatNumber(overview.counts.users)} />
          <MetricCard label="Organizations" value={formatNumber(overview.counts.organizations)} />
          <MetricCard
            label="Paid subscriptions"
            value={String(overview.revenue.activePaidSubscriptions)}
          />
          <MetricCard label="Trial accounts" value={String(overview.revenue.trials)} />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-zinc-300">Revenue</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="MRR (estimated)" value={formatCurrency(overview.revenue.mrr)} />
          <MetricCard label="ARR (estimated)" value={formatCurrency(overview.revenue.arr)} />
          <MetricCard label="Canceled / canceling" value={String(overview.revenue.canceled)} />
          <MetricCard label="Failed payments" value={String(overview.revenue.failedPayments)} />
        </div>
        <p className="text-xs text-zinc-500">{overview.revenue.note}</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-zinc-300">Usage</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <MetricCard label="Businesses" value={formatNumber(overview.counts.businesses)} />
          <MetricCard label="AI agents" value={formatNumber(overview.counts.agents)} />
          <MetricCard label="Software apps" value={formatNumber(overview.counts.software)} />
          <MetricCard label="Transactions" value={formatNumber(overview.counts.transactions)} />
          <MetricCard
            label="Integration connections"
            value={formatNumber(overview.counts.integrationConnections)}
          />
          <MetricCard
            label="Connected integrations"
            value={formatNumber(overview.counts.connectedIntegrations)}
          />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-white/[0.08] bg-zinc-900/40 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-medium text-zinc-200">Recent registrations</h2>
            <Link href="/admin/users" className="text-xs text-sky-400 hover:text-sky-300">
              View users
            </Link>
          </div>
          <ul className="space-y-2 text-sm">
            {overview.recentUsers.length === 0 ? (
              <li className="text-zinc-500">No users yet.</li>
            ) : (
              overview.recentUsers.map((user) => (
                <li
                  key={user.id}
                  className="flex items-center justify-between rounded-lg border border-white/[0.06] px-3 py-2"
                >
                  <span className="truncate text-zinc-300">{user.id.slice(0, 8)}…</span>
                  <span className="text-xs text-zinc-500">{formatDate(user.created_at)}</span>
                </li>
              ))
            )}
          </ul>
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-zinc-900/40 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-medium text-zinc-200">Operational alerts</h2>
            <Link href="/admin/system" className="text-xs text-sky-400 hover:text-sky-300">
              System
            </Link>
          </div>
          {overview.eventsError ? (
            <p className="text-sm text-amber-300">
              Platform events unavailable ({overview.eventsError}). Apply migration 009.
            </p>
          ) : overview.recentEvents.length === 0 ? (
            <p className="text-sm text-zinc-500">No platform events recorded yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {overview.recentEvents.slice(0, 8).map((event) => (
                <li
                  key={event.id}
                  className="rounded-lg border border-white/[0.06] px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs uppercase tracking-wide text-zinc-500">
                      {event.severity} · {event.category}
                    </span>
                    <span className="text-[11px] text-zinc-600">
                      {formatDate(event.created_at)}
                    </span>
                  </div>
                  <p className="mt-1 text-zinc-300">{event.message}</p>
                  <p className="mt-0.5 text-xs text-zinc-600">{event.source}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
