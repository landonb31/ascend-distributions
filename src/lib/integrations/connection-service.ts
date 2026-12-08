import type { SupabaseClient } from "@supabase/supabase-js";
import { encryptCredentials, decryptCredentials } from "./credentials";
import type { HealthStatus, IntegrationAuthMode } from "./types";

export type ConnectionRow = {
  id: string;
  organization_id: string;
  provider_id: string;
  status: string;
  health_status: string | null;
  last_synced_at: string | null;
  last_error: string | null;
  sync_started_at: string | null;
  account_label: string | null;
  auth_mode: string | null;
  credentials_encrypted: string | null;
};

export async function getOrgConnection(
  supabase: SupabaseClient,
  organizationId: string,
  providerId: string
) {
  const { data, error } = await supabase
    .from("integration_connections")
    .select(
      "id, organization_id, provider_id, status, health_status, last_synced_at, last_error, sync_started_at, account_label, auth_mode, credentials_encrypted"
    )
    .eq("organization_id", organizationId)
    .eq("provider_id", providerId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data as ConnectionRow | null;
}

export async function getConnectionById(
  supabase: SupabaseClient,
  organizationId: string,
  connectionId: string
) {
  const { data, error } = await supabase
    .from("integration_connections")
    .select(
      "id, organization_id, provider_id, status, health_status, last_synced_at, last_error, sync_started_at, account_label, auth_mode, credentials_encrypted"
    )
    .eq("id", connectionId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data as ConnectionRow | null;
}

export function loadDecryptedCredentials(connection: ConnectionRow) {
  if (!connection.credentials_encrypted) {
    throw new Error("Connection has no stored credentials");
  }
  return decryptCredentials(connection.credentials_encrypted);
}

/**
 * Persist authenticated credentials. Only call after provider auth succeeds.
 * Sets status=connected — never call this for speculative/pending states with secrets.
 */
export async function upsertConnectedCredentials(
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    providerId: string;
    authMode: IntegrationAuthMode;
    credentials: Record<string, unknown>;
    accountLabel?: string;
    createdBy?: string;
  }
) {
  const encrypted = encryptCredentials(input.credentials);
  const existing = await getOrgConnection(supabase, input.organizationId, input.providerId);
  const now = new Date().toISOString();

  if (existing) {
    const { data, error } = await supabase
      .from("integration_connections")
      .update({
        status: "connected",
        health_status: "healthy",
        credentials_encrypted: encrypted,
        auth_mode: input.authMode,
        account_label: input.accountLabel || existing.account_label,
        connected_by: input.createdBy || null,
        last_error: null,
        updated_at: now,
      })
      .eq("id", existing.id)
      .eq("organization_id", input.organizationId)
      .select("id, provider_id, status, health_status, account_label, auth_mode, last_synced_at")
      .single();

    if (error) throw new Error(error.message);
    return data;
  }

  const { data, error } = await supabase
    .from("integration_connections")
    .insert({
      organization_id: input.organizationId,
      provider_id: input.providerId,
      status: "connected",
      health_status: "healthy",
      credentials_encrypted: encrypted,
      auth_mode: input.authMode,
      account_label: input.accountLabel || null,
      connected_by: input.createdBy || null,
    })
    .select("id, provider_id, status, health_status, account_label, auth_mode, last_synced_at")
    .single();

  if (error) throw new Error(error.message);
  return data;
}

export async function markConnectionPending(
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    providerId: string;
    authMode: IntegrationAuthMode;
    createdBy?: string;
  }
) {
  const existing = await getOrgConnection(supabase, input.organizationId, input.providerId);
  const now = new Date().toISOString();

  if (existing) {
    const { data, error } = await supabase
      .from("integration_connections")
      .update({
        status: "pending",
        health_status: "unknown",
        auth_mode: input.authMode,
        last_error: null,
        updated_at: now,
      })
      .eq("id", existing.id)
      .eq("organization_id", input.organizationId)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return data;
  }

  const { data, error } = await supabase
    .from("integration_connections")
    .insert({
      organization_id: input.organizationId,
      provider_id: input.providerId,
      status: "pending",
      health_status: "unknown",
      auth_mode: input.authMode,
      connected_by: input.createdBy || null,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function updateConnectionHealth(
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    connectionId: string;
    healthStatus: HealthStatus;
    lastError?: string | null;
    accountLabel?: string;
    credentials?: Record<string, unknown>;
    lastSyncedAt?: string;
    clearSyncLock?: boolean;
  }
) {
  const patch: Record<string, unknown> = {
    health_status: input.healthStatus,
    updated_at: new Date().toISOString(),
  };
  if (input.lastError !== undefined) patch.last_error = input.lastError;
  if (input.accountLabel !== undefined) patch.account_label = input.accountLabel;
  if (input.lastSyncedAt) patch.last_synced_at = input.lastSyncedAt;
  if (input.clearSyncLock) patch.sync_started_at = null;
  if (input.credentials) {
    patch.credentials_encrypted = encryptCredentials(input.credentials);
  }
  if (input.healthStatus === "error") {
    patch.status = "error";
  } else if (input.healthStatus === "disconnected") {
    patch.status = "disconnected";
  } else if (input.healthStatus === "healthy" || input.healthStatus === "degraded") {
    patch.status = "connected";
  }

  const { error } = await supabase
    .from("integration_connections")
    .update(patch)
    .eq("id", input.connectionId)
    .eq("organization_id", input.organizationId);

  if (error) throw new Error(error.message);
}

export async function clearConnectionCredentials(
  supabase: SupabaseClient,
  organizationId: string,
  connectionId: string
) {
  const { error } = await supabase
    .from("integration_connections")
    .update({
      status: "disconnected",
      health_status: "disconnected",
      credentials_encrypted: null,
      last_error: null,
      sync_started_at: null,
      account_label: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", connectionId)
    .eq("organization_id", organizationId);

  if (error) throw new Error(error.message);
}

const SYNC_LOCK_MS = 5 * 60 * 1000;

/** Acquire sync lock; returns false if another sync is in progress. */
export async function acquireSyncLock(
  supabase: SupabaseClient,
  organizationId: string,
  connectionId: string
): Promise<boolean> {
  const connection = await getConnectionById(supabase, organizationId, connectionId);
  if (!connection) return false;
  if (connection.sync_started_at) {
    const started = new Date(connection.sync_started_at).getTime();
    if (Date.now() - started < SYNC_LOCK_MS) {
      return false;
    }
  }

  const previous = connection.sync_started_at;
  const now = new Date().toISOString();
  let query = supabase
    .from("integration_connections")
    .update({ sync_started_at: now, updated_at: now })
    .eq("id", connectionId)
    .eq("organization_id", organizationId);

  // Compare-and-set against the observed lock value to reduce duplicate sync races
  query = previous ? query.eq("sync_started_at", previous) : query.is("sync_started_at", null);

  const { data, error } = await query.select("id").maybeSingle();
  if (error || !data) return false;
  return true;
}

export async function releaseSyncLock(
  supabase: SupabaseClient,
  organizationId: string,
  connectionId: string
) {
  await supabase
    .from("integration_connections")
    .update({ sync_started_at: null, updated_at: new Date().toISOString() })
    .eq("id", connectionId)
    .eq("organization_id", organizationId);
}
