import { PageHeader } from "@/components/ascend/page-header";
import { MetricCard } from "@/components/ascend/metric-card";
import {
  getStripeMode,
  getStripeTestModeStatus,
  isStripeConfigured,
} from "@/lib/stripe/config";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isCredentialEncryptionConfigured } from "@/lib/integrations/credentials";
import { getMarketplaceProviders } from "@/lib/integrations/framework";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "System Health" };

export default async function AdminSystemPage() {
  const stripeStatus = getStripeTestModeStatus();
  const admin = createAdminClient();

  let dbOk = false;
  let dbError: string | null = null;
  try {
    const { error } = await admin.from("users").select("id", { head: true, count: "exact" });
    dbOk = !error;
    dbError = error?.message || null;
  } catch (error) {
    dbOk = false;
    dbError = error instanceof Error ? error.message : "Connection failed";
  }

  const [{ data: events }, { count: rateLimitCount }, { count: pendingExports }] =
    await Promise.all([
      admin
        .from("platform_events")
        .select("id, category, severity, source, message, created_at")
        .order("created_at", { ascending: false })
        .limit(40),
      admin.from("rate_limit_buckets").select("id", { count: "exact", head: true }),
      admin
        .from("account_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
    ]);

  const providers = getMarketplaceProviders();
  const readyProviders = providers.filter((p) => p.runtimeReady).length;

  return (
    <div className="space-y-8">
      <PageHeader
        title="System health"
        description="Infrastructure connectivity and operational alerts for ASCEND Systems LLC. Sensitive customer payloads are never stored in event messages."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard
          label="Database"
          value={dbOk ? "Connected" : "Error"}
          hint={dbError || undefined}
        />
        <MetricCard
          label="Supabase auth"
          value={isSupabaseConfigured() ? "Configured" : "Missing"}
        />
        <MetricCard
          label="Stripe mode"
          value={getStripeMode()}
          hint={
            stripeStatus.requested
              ? stripeStatus.configured
                ? "Test mode ready"
                : `Test incomplete (${stripeStatus.missing.length} missing)`
              : isStripeConfigured()
                ? "Live/default keys present"
                : "Not configured"
          }
        />
        <MetricCard
          label="Resend email"
          value={process.env.RESEND_API_KEY ? "Configured" : "Missing"}
        />
        <MetricCard
          label="Credential encryption"
          value={isCredentialEncryptionConfigured() ? "Configured" : "Missing"}
          hint="CREDENTIALS_ENCRYPTION_KEY"
        />
        <MetricCard
          label="Integration adapters ready"
          value={`${readyProviders}/${providers.length}`}
        />
        <MetricCard label="Rate-limit buckets" value={String(rateLimitCount || 0)} />
        <MetricCard label="Pending account requests" value={String(pendingExports || 0)} />
      </div>

      <section className="rounded-xl border border-white/[0.08] bg-zinc-900/40 p-5 space-y-4">
        <h2 className="text-sm font-medium text-zinc-200">Recent platform events</h2>
        {!events ? (
          <p className="text-sm text-amber-300">
            Events table unavailable. Apply migration 009_saas_ops_platform.sql.
          </p>
        ) : events.length === 0 ? (
          <p className="text-sm text-zinc-500">No events recorded yet.</p>
        ) : (
          <ul className="space-y-2">
            {events.map((event) => (
              <li
                key={event.id}
                className="rounded-lg border border-white/[0.06] px-3 py-2.5 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs uppercase tracking-wide text-zinc-500">
                    {event.severity} · {event.category}
                  </span>
                  <span className="text-[11px] text-zinc-600">
                    {formatDate(event.created_at)}
                  </span>
                </div>
                <p className="mt-1 text-zinc-200">{event.message}</p>
                <p className="text-xs text-zinc-600">{event.source}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
