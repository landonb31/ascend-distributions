import { createAdminClient } from "@/lib/supabase/admin";
import {
  getStripeMode,
  getStripeTestModeStatus,
  isStripeConfigured,
  isStripeTestModeRequested,
} from "@/lib/stripe/config";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCredentialEncryptionStatus } from "@/lib/integrations/credentials";
import { getMarketplaceProviders } from "@/lib/integrations/framework";

export type LaunchStatus = "READY" | "NEEDS_CONFIGURATION" | "BLOCKED";

export type LaunchCheck = {
  id: string;
  label: string;
  status: LaunchStatus;
  detail: string;
};

function statusFrom(ok: boolean, blocked = false, needsConfig = false): LaunchStatus {
  if (ok) return "READY";
  if (blocked) return "BLOCKED";
  if (needsConfig) return "NEEDS_CONFIGURATION";
  return "NEEDS_CONFIGURATION";
}

export async function loadLaunchReadiness(): Promise<{
  checks: LaunchCheck[];
  summary: { ready: number; needsConfiguration: number; blocked: number };
  pendingAccountRequests: number;
  recentErrorEvents: number;
}> {
  const checks: LaunchCheck[] = [];
  const admin = createAdminClient();

  // Database
  let dbOk = false;
  let dbDetail = "Unable to query database";
  try {
    const { error } = await admin.from("users").select("id", { head: true, count: "exact" });
    dbOk = !error;
    dbDetail = error ? error.message : "Connected to Supabase Postgres";
  } catch (error) {
    dbDetail = error instanceof Error ? error.message : "Connection failed";
  }
  checks.push({
    id: "database",
    label: "Database connectivity",
    status: statusFrom(dbOk, !dbOk),
    detail: dbDetail,
  });

  // Migrations (probe tables from 006-010). Prefer a real column per table —
  // rate_limit_buckets has no `id` PK, so probing `id` falsely reports missing.
  const requiredTables: Array<{ table: string; column: string }> = [
    { table: "organizations", column: "id" },
    { table: "organization_members", column: "id" },
    { table: "organization_invitations", column: "id" },
    { table: "rate_limit_buckets", column: "bucket_key" },
    { table: "platform_events", column: "id" },
    { table: "account_requests", column: "id" },
    { table: "platform_admin_audit", column: "id" },
    { table: "data_export_artifacts", column: "id" },
  ];
  const missingTables: string[] = [];
  for (const { table, column } of requiredTables) {
    const { error } = await admin.from(table).select(column, { head: true, count: "exact" });
    if (error) missingTables.push(table);
  }
  checks.push({
    id: "migrations",
    label: "Migration status",
    status: missingTables.length === 0 ? "READY" : "BLOCKED",
    detail:
      missingTables.length === 0
        ? "Required launch tables present (006–010)"
        : `Missing tables: ${missingTables.join(", ")}`,
  });

  // Auth / Supabase
  const supabaseOk = isSupabaseConfigured();
  checks.push({
    id: "authentication",
    label: "Authentication",
    status: statusFrom(supabaseOk, !supabaseOk),
    detail: supabaseOk
      ? "Supabase URL and anon/service keys configured"
      : "Supabase public configuration incomplete",
  });

  // Email
  const emailOk = Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
  checks.push({
    id: "email",
    label: "Email delivery",
    status: statusFrom(emailOk, false, !emailOk),
    detail: emailOk
      ? "Resend API key and from-address configured"
      : "RESEND_API_KEY / RESEND_FROM_EMAIL missing",
  });

  // Stripe test
  const stripeStatus = getStripeTestModeStatus();
  const stripeTestReady = stripeStatus.configured && getStripeMode() === "test";
  checks.push({
    id: "stripe_test",
    label: "Stripe test configuration",
    status: stripeTestReady
      ? "READY"
      : isStripeTestModeRequested()
        ? "BLOCKED"
        : "NEEDS_CONFIGURATION",
    detail: stripeTestReady
      ? "Test mode keys and prices configured"
      : stripeStatus.missing.length
        ? `Missing: ${stripeStatus.missing.join(", ")}`
        : isStripeConfigured()
          ? "Live/default Stripe present — enable STRIPE_USE_TEST_MODE with *_TEST keys for launch verification"
          : "Stripe not configured",
  });

  checks.push({
    id: "stripe_webhook",
    label: "Stripe webhook health",
    status: stripeTestReady
      ? "READY"
      : process.env.STRIPE_WEBHOOK_SECRET_TEST
        ? "NEEDS_CONFIGURATION"
        : "NEEDS_CONFIGURATION",
    detail: process.env.STRIPE_WEBHOOK_SECRET_TEST
      ? "STRIPE_WEBHOOK_SECRET_TEST present (endpoint must be pointed at /api/stripe/webhook)"
      : "STRIPE_WEBHOOK_SECRET_TEST missing",
  });

  // Encryption
  const enc = getCredentialEncryptionStatus();
  checks.push({
    id: "encryption",
    label: "Encryption configuration",
    status: enc.configured ? "READY" : "NEEDS_CONFIGURATION",
    detail: enc.configured
      ? `AES-256-GCM ready (min key ${enc.minKeyLength} chars)`
      : enc.issues.join("; "),
  });

  // Integrations
  const providers = getMarketplaceProviders();
  const readyProviders = providers.filter((p) => p.runtimeReady).length;
  checks.push({
    id: "integrations",
    label: "Integration readiness",
    status: readyProviders > 0 ? "READY" : "NEEDS_CONFIGURATION",
    detail: `${readyProviders}/${providers.length} adapters runtime-ready (others Awaiting configuration)`,
  });

  // Build health — only READY when a production build artifact exists on disk
  let buildStatus: LaunchStatus = "NEEDS_CONFIGURATION";
  let buildDetail =
    "No .next/BUILD_ID found — run npm run build and keep the artifact for launch verification";
  try {
    const { access, readFile } = await import("fs/promises");
    const { join } = await import("path");
    const buildIdPath = join(process.cwd(), ".next", "BUILD_ID");
    await access(buildIdPath);
    const buildId = (await readFile(buildIdPath, "utf8")).trim();
    if (buildId) {
      buildStatus = "READY";
      buildDetail = `Production build artifact present (BUILD_ID ${buildId.slice(0, 12)})`;
    }
  } catch {
    // leave NEEDS_CONFIGURATION — never fabricate READY
  }
  checks.push({
    id: "build",
    label: "Build health",
    status: buildStatus,
    detail: buildDetail,
  });

  // Error events + pending requests
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [{ count: errorEvents }, { count: pendingRequests }, { count: admins }] =
    await Promise.all([
      admin
        .from("platform_events")
        .select("id", { count: "exact", head: true })
        .in("severity", ["error", "critical"])
        .gte("created_at", since),
      admin
        .from("account_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      admin.from("users").select("id", { count: "exact", head: true }).eq("role", "admin"),
    ]);

  checks.push({
    id: "errors",
    label: "Error events (24h)",
    status: (errorEvents || 0) > 20 ? "BLOCKED" : (errorEvents || 0) > 0 ? "NEEDS_CONFIGURATION" : "READY",
    detail: `${errorEvents || 0} error/critical platform events in the last 24 hours`,
  });

  checks.push({
    id: "account_requests",
    label: "Pending account requests",
    status: (pendingRequests || 0) > 0 ? "NEEDS_CONFIGURATION" : "READY",
    detail: `${pendingRequests || 0} pending export/deletion requests`,
  });

  checks.push({
    id: "platform_admin",
    label: "Platform administrator",
    status: (admins || 0) > 0 ? "READY" : "BLOCKED",
    detail:
      (admins || 0) > 0
        ? `${admins} platform admin account(s)`
        : "No platform admin — run scripts/promote-platform-admin.mjs",
  });

  const summary = {
    ready: checks.filter((c) => c.status === "READY").length,
    needsConfiguration: checks.filter((c) => c.status === "NEEDS_CONFIGURATION").length,
    blocked: checks.filter((c) => c.status === "BLOCKED").length,
  };

  return {
    checks,
    summary,
    pendingAccountRequests: pendingRequests || 0,
    recentErrorEvents: errorEvents || 0,
  };
}
