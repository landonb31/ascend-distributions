import type { SupabaseClient } from "@supabase/supabase-js";
import { getIntegrationAdapter } from "./framework";
import {
  acquireSyncLock,
  getConnectionById,
  loadDecryptedCredentials,
  releaseSyncLock,
  updateConnectionHealth,
} from "./connection-service";
import { upsertIntegrationTransactions } from "./transaction-sync";
import type { HealthResult, SyncResult } from "./types";
import { logPlatformEvent } from "@/lib/ops/events";

async function maybeRefreshCredentials(
  supabase: SupabaseClient,
  organizationId: string,
  connectionId: string,
  providerId: string,
  credentials: Record<string, unknown>
) {
  const adapter = getIntegrationAdapter(providerId);
  if (!adapter?.refreshToken) return credentials;

  const expiresAt = credentials.expires_at;
  if (typeof expiresAt !== "number") return credentials;
  if (expiresAt > Date.now() + 60_000) return credentials;
  if (!credentials.refresh_token) return credentials;

  try {
    const refreshed = await adapter.refreshToken(credentials);
    const merged = { ...credentials, ...refreshed };
    await updateConnectionHealth(supabase, {
      organizationId,
      connectionId,
      healthStatus: "healthy",
      credentials: merged,
      lastError: null,
    });
    return merged;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Token refresh failed";
    await updateConnectionHealth(supabase, {
      organizationId,
      connectionId,
      healthStatus: "error",
      lastError: message,
    });
    throw error;
  }
}

export async function runConnectionSync(
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    connectionId: string;
    userId?: string;
  }
): Promise<SyncResult> {
  const connection = await getConnectionById(
    supabase,
    input.organizationId,
    input.connectionId
  );
  if (!connection) {
    return { ok: false, records: 0, error: "Connection not found", healthStatus: "error" };
  }
  if (connection.status !== "connected") {
    return {
      ok: false,
      records: 0,
      error: "Connection is not authenticated",
      healthStatus: "error",
    };
  }

  const adapter = getIntegrationAdapter(connection.provider_id);
  if (!adapter?.isImplemented) {
    return {
      ok: false,
      records: 0,
      error: "Provider adapter is not implemented",
      healthStatus: "error",
    };
  }

  const locked = await acquireSyncLock(supabase, input.organizationId, input.connectionId);
  if (!locked) {
    return {
      ok: false,
      records: 0,
      error: "Synchronization already in progress",
      healthStatus: "degraded",
    };
  }

  try {
    let credentials = loadDecryptedCredentials(connection);
    credentials = await maybeRefreshCredentials(
      supabase,
      input.organizationId,
      input.connectionId,
      connection.provider_id,
      credentials
    );

    const result = await adapter.sync(credentials, {
      organizationId: input.organizationId,
      connectionId: input.connectionId,
    });

    let written = 0;
    if (result.ok && Array.isArray(result.syncedRecords)) {
      written = await upsertIntegrationTransactions(supabase, {
        organizationId: input.organizationId,
        connectionId: input.connectionId,
        records: result.syncedRecords,
      });
    }

    // Persist Plaid (and similar) linked account snapshots when provided
    const usageAccounts = Array.isArray((result.usage as { accounts?: unknown[] } | undefined)?.accounts)
      ? ((result.usage as { accounts: Array<Record<string, unknown>> }).accounts)
      : [];
    if (result.ok && usageAccounts.length > 0 && connection.provider_id === "plaid") {
      for (const account of usageAccounts) {
        const externalId = String(account.account_id || "");
        if (!externalId) continue;
        const balances = (account.balances || {}) as Record<string, unknown>;
        await supabase.from("integration_linked_accounts").upsert(
          {
            organization_id: input.organizationId,
            connection_id: input.connectionId,
            provider_id: "plaid",
            external_account_id: externalId,
            name: typeof account.name === "string" ? account.name : null,
            official_name:
              typeof account.official_name === "string" ? account.official_name : null,
            account_type: typeof account.type === "string" ? account.type : null,
            account_subtype: typeof account.subtype === "string" ? account.subtype : null,
            mask: typeof account.mask === "string" ? account.mask : null,
            available_balance:
              typeof balances.available === "number" ? balances.available : null,
            current_balance: typeof balances.current === "number" ? balances.current : null,
            currency: String(balances.iso_currency_code || "USD").toUpperCase(),
            metadata: account,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "organization_id,connection_id,external_account_id" }
        );
      }
    }

    await updateConnectionHealth(supabase, {
      organizationId: input.organizationId,
      connectionId: input.connectionId,
      healthStatus: result.ok ? result.healthStatus : "error",
      lastError: result.ok ? null : result.error || "Sync failed",
      accountLabel: result.accountLabel,
      lastSyncedAt: result.ok ? new Date().toISOString() : undefined,
      clearSyncLock: true,
      credentials: result.ok && result.updatedCredentials ? result.updatedCredentials : undefined,
    });

    await logPlatformEvent({
      category: "integration_sync",
      severity: result.ok ? "info" : "error",
      source: `integrations.sync.${connection.provider_id}`,
      message: result.ok ? `Synced ${written} records` : result.error || "Sync failed",
      organizationId: input.organizationId,
      userId: input.userId,
      metadata: {
        connectionId: input.connectionId,
        providerId: connection.provider_id,
        records: written,
      },
    });

    return { ...result, records: written, syncedRecords: undefined };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed";
    await updateConnectionHealth(supabase, {
      organizationId: input.organizationId,
      connectionId: input.connectionId,
      healthStatus: "error",
      lastError: message,
      clearSyncLock: true,
    });
    await logPlatformEvent({
      category: "integration_sync",
      severity: "error",
      source: `integrations.sync.${connection.provider_id}`,
      message: "Sync exception",
      organizationId: input.organizationId,
      userId: input.userId,
      metadata: { connectionId: input.connectionId },
    });
    return { ok: false, records: 0, error: message, healthStatus: "error" };
  } finally {
    await releaseSyncLock(supabase, input.organizationId, input.connectionId);
  }
}

export async function runConnectionHealthCheck(
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    connectionId: string;
    userId?: string;
  }
): Promise<HealthResult> {
  const connection = await getConnectionById(
    supabase,
    input.organizationId,
    input.connectionId
  );
  if (!connection) {
    return { ok: false, healthStatus: "disconnected", message: "Connection not found" };
  }
  if (connection.status !== "connected" || !connection.credentials_encrypted) {
    return {
      ok: false,
      healthStatus: "disconnected",
      message: "Not authenticated",
    };
  }

  const adapter = getIntegrationAdapter(connection.provider_id);
  if (!adapter?.isImplemented) {
    return { ok: false, healthStatus: "error", message: "Adapter not implemented" };
  }

  try {
    let credentials = loadDecryptedCredentials(connection);
    credentials = await maybeRefreshCredentials(
      supabase,
      input.organizationId,
      input.connectionId,
      connection.provider_id,
      credentials
    );
    const result = await adapter.healthCheck(credentials);
    await updateConnectionHealth(supabase, {
      organizationId: input.organizationId,
      connectionId: input.connectionId,
      healthStatus: result.healthStatus,
      lastError: result.ok ? null : result.message || "Health check failed",
      accountLabel: result.accountLabel,
    });
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Health check failed";
    await updateConnectionHealth(supabase, {
      organizationId: input.organizationId,
      connectionId: input.connectionId,
      healthStatus: "error",
      lastError: message,
    });
    return { ok: false, healthStatus: "error", message };
  }
}
