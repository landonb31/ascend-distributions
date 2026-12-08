import { PageHeader } from "@/components/ascend/page-header";
import { loadLaunchReadiness, type LaunchStatus } from "@/lib/launch/readiness";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

export const metadata = { title: "Launch Control" };

function badgeClass(status: LaunchStatus) {
  if (status === "READY") return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
  if (status === "BLOCKED") return "border-rose-500/30 bg-rose-500/10 text-rose-300";
  return "border-amber-500/30 bg-amber-500/10 text-amber-200";
}

export default async function AdminLaunchPage() {
  const readiness = await loadLaunchReadiness();
  const overall =
    readiness.summary.blocked > 0
      ? "BLOCKED"
      : readiness.summary.needsConfiguration > 0
        ? "NEEDS_CONFIGURATION"
        : "READY";

  return (
    <div className="space-y-8">
      <PageHeader
        title="Launch Control"
        description="Real configuration and health signals for ASCEND’s first controlled customer launch. Statuses are never fabricated."
      />

      <Alert
        variant={
          overall === "READY" ? "success" : overall === "BLOCKED" ? "destructive" : "warning"
        }
      >
        <AlertTitle>Overall: {overall.replaceAll("_", " ")}</AlertTitle>
        <AlertDescription>
          {readiness.summary.ready} ready · {readiness.summary.needsConfiguration} need
          configuration · {readiness.summary.blocked} blocked ·{" "}
          {readiness.pendingAccountRequests} pending account requests ·{" "}
          {readiness.recentErrorEvents} error events (24h)
        </AlertDescription>
      </Alert>

      <div className="space-y-3">
        {readiness.checks.map((check) => (
          <div
            key={check.id}
            className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-zinc-900/40 p-4 sm:flex-row sm:items-start sm:justify-between"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-zinc-100">{check.label}</p>
              <p className="mt-1 text-sm text-zinc-500">{check.detail}</p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide",
                badgeClass(check.status)
              )}
            >
              {check.status.replaceAll("_", " ")}
            </span>
          </div>
        ))}
      </div>

      <Alert variant="info">
        <AlertTitle>Stripe test-mode checklist</AlertTitle>
        <AlertDescription>
          Set STRIPE_USE_TEST_MODE=true and all STRIPE_*_TEST / price_*_TEST variables. Point a
          Stripe test webhook to /api/stripe/webhook. Do not use live keys for launch verification.
          See docs/STRIPE_TEST_MODE_CHECKLIST.md.
        </AlertDescription>
      </Alert>
    </div>
  );
}
