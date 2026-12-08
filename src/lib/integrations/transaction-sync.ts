import type { SupabaseClient } from "@supabase/supabase-js";
import type { SyncRecord } from "./types";

/**
 * Upsert integration-sourced transactions by (organization_id, external_id).
 * Never invents amounts — only persists provider-returned records.
 * Never overwrites manually entered (source=manual) rows.
 */
export async function upsertIntegrationTransactions(
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    connectionId: string;
    records: SyncRecord[];
  }
): Promise<number> {
  if (input.records.length === 0) return 0;

  let written = 0;
  for (const record of input.records) {
    if (!record.externalId) continue;

    const meta = (record.metadata || {}) as Record<string, unknown>;
    const removed = meta.removed === true;
    const pending = meta.pending === true;
    const transferLike = meta.transfer_like === true;

    // Removals: delete integration row if present (e.g. pending replaced by posted)
    if (removed) {
      await supabase
        .from("transactions")
        .delete()
        .eq("organization_id", input.organizationId)
        .eq("external_id", record.externalId)
        .eq("source", "integration");
      continue;
    }

    if (!Number.isFinite(record.amount) || record.amount < 0) continue;

    // Pending: store for visibility but flag so financials can exclude if needed.
    // Transfer-like: keep a single leg only (still store; mark so UI can filter).
    const payload = {
      organization_id: input.organizationId,
      type: record.type,
      amount: record.amount,
      currency: (record.currency || "USD").toUpperCase().slice(0, 8),
      category: record.category || null,
      description: record.description || null,
      occurred_at: record.occurredAt,
      source: "integration" as const,
      integration_connection_id: input.connectionId,
      external_id: record.externalId,
      metadata: {
        ...meta,
        pending,
        transfer_like: transferLike,
        // Posted supersedes prior pending twin when pending_transaction_id present
      },
      updated_at: new Date().toISOString(),
    };

    // If this posted tx replaces a pending one, remove the pending twin
    const pendingTwinId =
      typeof meta.pending_transaction_id === "string" && meta.pending_transaction_id
        ? `plaid_${meta.pending_transaction_id}`
        : null;
    if (!pending && pendingTwinId) {
      await supabase
        .from("transactions")
        .delete()
        .eq("organization_id", input.organizationId)
        .eq("external_id", pendingTwinId)
        .eq("source", "integration");
    }

    const { data: existing } = await supabase
      .from("transactions")
      .select("id, source")
      .eq("organization_id", input.organizationId)
      .eq("external_id", record.externalId)
      .maybeSingle();

    if (existing?.id) {
      // Never overwrite manually entered financial records
      if (existing.source && existing.source !== "integration") {
        continue;
      }
      const { error } = await supabase
        .from("transactions")
        .update(payload)
        .eq("id", existing.id)
        .eq("organization_id", input.organizationId)
        .eq("source", "integration");
      if (!error) written += 1;
    } else {
      const { error } = await supabase.from("transactions").insert(payload);
      if (!error) written += 1;
    }
  }

  return written;
}
