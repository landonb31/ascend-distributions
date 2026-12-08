import { createAdminClient } from "@/lib/supabase/admin";

export type PlatformEventCategory =
  | "api_error"
  | "database"
  | "webhook"
  | "email"
  | "integration_sync"
  | "background_job"
  | "rate_limit"
  | "auth"
  | "billing";

export type PlatformEventSeverity = "info" | "warning" | "error" | "critical";

/**
 * Persist an operational event for administrators.
 * Never include secrets, passwords, tokens, or full customer PII in message/metadata.
 */
export async function logPlatformEvent(input: {
  category: PlatformEventCategory;
  severity?: PlatformEventSeverity;
  source: string;
  message: string;
  organizationId?: string | null;
  userId?: string | null;
  metadata?: Record<string, unknown>;
}) {
  try {
    const admin = createAdminClient();
    const safeMeta: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input.metadata || {})) {
      const lower = key.toLowerCase();
      if (
        lower.includes("password") ||
        lower.includes("secret") ||
        lower.includes("token") ||
        lower.includes("key") ||
        lower.includes("authorization")
      ) {
        continue;
      }
      safeMeta[key] = value;
    }

    await admin.from("platform_events").insert({
      category: input.category,
      severity: input.severity || "info",
      source: input.source.slice(0, 120),
      message: input.message.slice(0, 500),
      organization_id: input.organizationId || null,
      user_id: input.userId || null,
      metadata: safeMeta,
    });
  } catch (error) {
    // Never throw from observability path
    console.error("[platform_event]", input.category, input.source, error instanceof Error ? error.message : "unknown");
  }
}
