import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPlaidConfigured } from "@/lib/integrations/adapters/plaid";
import {
  loadDecryptedCredentials,
  type ConnectionRow,
} from "@/lib/integrations/connection-service";
import { runConnectionSync } from "@/lib/integrations/sync-service";
import { verifyPlaidWebhook } from "@/lib/integrations/plaid-webhook";
import { logPlatformEvent } from "@/lib/ops/events";
import { redactProviderErrorMessage } from "@/lib/integrations/credentials";

/**
 * Plaid webhooks — Sandbox/Production.
 * Verifies JWT signature, then triggers org-scoped sync for TRANSACTIONS updates.
 */
export async function POST(request: Request) {
  if (!isPlaidConfigured()) {
    return NextResponse.json({ error: "Plaid not configured" }, { status: 503 });
  }

  const body = await request.text();
  const verification = await verifyPlaidWebhook({
    body,
    plaidVerificationHeader: request.headers.get("plaid-verification"),
  });

  if (!verification.ok) {
    await logPlatformEvent({
      category: "integration_sync",
      severity: "warning",
      source: "integrations.plaid.webhook",
      message: "Plaid webhook verification failed",
      metadata: { error: verification.error },
    });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: {
    webhook_type?: string;
    webhook_code?: string;
    item_id?: string;
    error?: { error_code?: string; error_message?: string } | null;
  };
  try {
    payload = JSON.parse(body) as typeof payload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const itemId = payload.item_id;
  if (!itemId) {
    return NextResponse.json({ ok: true, skipped: "missing_item_id" });
  }

  try {
    const admin = createAdminClient();
    // Find connection by encrypted credentials is hard; store item_id lookup via metadata scan
    // Prefer connections where account_label/provider match and credentials decrypt contains item_id.
    const { data: connections } = await admin
      .from("integration_connections")
      .select(
        "id, organization_id, provider_id, status, health_status, last_synced_at, last_error, sync_started_at, account_label, auth_mode, credentials_encrypted"
      )
      .eq("provider_id", "plaid")
      .eq("status", "connected")
      .limit(200);

    let matched:
      | { id: string; organization_id: string }
      | null = null;

    for (const row of (connections || []) as ConnectionRow[]) {
      try {
        const creds = loadDecryptedCredentials(row);
        if (creds.item_id === itemId) {
          matched = { id: row.id, organization_id: row.organization_id };
          break;
        }
      } catch {
        continue;
      }
    }

    if (!matched) {
      await logPlatformEvent({
        category: "integration_sync",
        severity: "info",
        source: "integrations.plaid.webhook",
        message: "Plaid webhook for unknown item",
        metadata: {
          item_id: itemId,
          webhook_type: payload.webhook_type,
          webhook_code: payload.webhook_code,
        },
      });
      return NextResponse.json({ ok: true, matched: false });
    }

    const shouldSync =
      payload.webhook_type === "TRANSACTIONS" ||
      payload.webhook_type === "ITEM" ||
      payload.webhook_code === "SYNC_UPDATES_AVAILABLE" ||
      payload.webhook_code === "DEFAULT_UPDATE" ||
      payload.webhook_code === "INITIAL_UPDATE" ||
      payload.webhook_code === "HISTORICAL_UPDATE";

    if (shouldSync && !payload.error) {
      await runConnectionSync(admin, {
        organizationId: matched.organization_id,
        connectionId: matched.id,
      });
    }

    await admin.from("audit_logs").insert({
      organization_id: matched.organization_id,
      action: "integration.plaid_webhook",
      resource_type: "integration_connection",
      resource_id: matched.id,
      metadata: {
        webhook_type: payload.webhook_type,
        webhook_code: payload.webhook_code,
        item_id: itemId,
        synced: Boolean(shouldSync && !payload.error),
      },
    });

    await admin.from("integration_webhook_events").insert({
      provider_id: "plaid",
      organization_id: matched.organization_id,
      connection_id: matched.id,
      event_type: payload.webhook_type || null,
      event_code: payload.webhook_code || null,
      external_item_id: itemId,
      payload: {
        webhook_type: payload.webhook_type,
        webhook_code: payload.webhook_code,
        error: payload.error || null,
      },
      verified: true,
    });

    return NextResponse.json({ ok: true, matched: true, synced: Boolean(shouldSync) });
  } catch (error) {
    await logPlatformEvent({
      category: "integration_sync",
      severity: "error",
      source: "integrations.plaid.webhook",
      message: redactProviderErrorMessage(
        error instanceof Error ? error.message : "Plaid webhook handler failed"
      ),
      metadata: { item_id: itemId },
    });
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 });
  }
}
