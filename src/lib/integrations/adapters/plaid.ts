import { isCredentialEncryptionConfigured } from "../credentials";
import type { IntegrationAdapter, SyncRecord } from "../types";
import {
  createPlaidLinkToken,
  exchangePlaidPublicToken,
  getPlaidItem,
  isPlaidConfigured,
  mapAccount,
  removePlaidItem,
  syncPlaidTransactions,
  type MappedPlaidTx,
} from "./plaid-client";

function env(key: string) {
  return process.env[key]?.trim() || "";
}

function toSyncRecord(tx: MappedPlaidTx): SyncRecord {
  // Plaid: positive amount = money leaving the account (expense / outflow)
  const type = tx.amount >= 0 ? "expense" : "income";
  return {
    externalId: `plaid_${tx.transaction_id}`,
    type,
    amount: Math.abs(Number(tx.amount)),
    currency: (tx.iso_currency_code || "USD").toUpperCase(),
    category: tx.personal_finance_category || tx.category?.[0] || "plaid",
    description: tx.merchant_name || tx.name,
    occurredAt: tx.datetime || new Date(`${tx.date}T12:00:00.000Z`).toISOString(),
    metadata: {
      provider: "plaid",
      account_id: tx.account_id,
      merchant_name: tx.merchant_name,
      pending: tx.pending,
      pending_transaction_id: tx.pending_transaction_id,
      payment_channel: tx.payment_channel,
      transfer_like: tx.transfer_like,
      transaction_code: tx.transaction_code,
      plaid_name: tx.name,
    },
  };
}

export const plaidAdapter: IntegrationAdapter = {
  providerId: "plaid",
  authModes: ["api_key"],
  preferredAuthMode: "api_key",
  isImplemented: true,
  isRuntimeReady: () => isCredentialEncryptionConfigured() && isPlaidConfigured(),
  getConfigInstructions: () =>
    env("PLAID_CLIENT_ID") && env("PLAID_SECRET")
      ? "Connect a bank with Plaid Link (Sandbox). Test login: user_good / pass_good (MFA 1234)."
      : "Set PLAID_CLIENT_ID, PLAID_SECRET, and PLAID_ENV=sandbox, then use Connect with Plaid Link.",

  validateApiKey: async (input) => {
    const publicToken = (input.public_token || "").trim();
    const accessToken = (input.access_token || input.api_key || "").trim();

    if (publicToken) {
      const exchanged = await exchangePlaidPublicToken(publicToken);
      return {
        auth_mode: "api_key",
        ...exchanged,
      };
    }

    if (!accessToken) {
      throw new Error("Plaid public_token (from Link) or access_token is required");
    }

    const item = await getPlaidItem(accessToken);
    const institutionId = item.data.item.institution_id || undefined;
    // Prefer a light accounts probe; avoid full transactions sync during validate
    let accounts: ReturnType<typeof mapAccount>[] = [];
    try {
      const { getPlaidClient } = await import("./plaid-client");
      const client = getPlaidClient();
      const accountsRes = await client.accountsGet({ access_token: accessToken });
      accounts = (accountsRes.data.accounts || []).map(mapAccount);
    } catch {
      accounts = [];
    }

    return {
      auth_mode: "api_key",
      access_token: accessToken,
      item_id: item.data.item.item_id,
      institution_id: institutionId,
      accounts,
      transactions_cursor: "",
      account_label: institutionId ? `Plaid (${institutionId})` : "Plaid bank link",
    };
  },

  sync: async (credentials) => {
    try {
      const accessToken = String(credentials.access_token || "");
      if (!accessToken) throw new Error("Missing Plaid access token");

      const cursor =
        typeof credentials.transactions_cursor === "string"
          ? credentials.transactions_cursor
          : "";

      const result = await syncPlaidTransactions({
        accessToken,
        cursor,
        maxPages: 50,
      });

      const syncedRecords: SyncRecord[] = [];
      const seen = new Set<string>();

      for (const tx of [...result.added, ...result.modified]) {
        if (seen.has(tx.transaction_id)) continue;
        seen.add(tx.transaction_id);
        syncedRecords.push(toSyncRecord(tx));
      }

      // Removals are represented so ledger can soft-delete / skip pending replacements
      for (const removed of result.removed) {
        if (!removed.transaction_id) continue;
        syncedRecords.push({
          externalId: `plaid_${removed.transaction_id}`,
          type: "expense",
          amount: 0,
          currency: "USD",
          description: "Plaid removed transaction",
          occurredAt: new Date().toISOString(),
          metadata: {
            provider: "plaid",
            removed: true,
            account_id: removed.account_id,
          },
        });
      }

      return {
        ok: true,
        records: syncedRecords.length,
        syncedRecords,
        balances: result.accounts.map((a) => ({
          amount: a.balances.current ?? a.balances.available ?? 0,
          currency: (a.balances.iso_currency_code || "USD").toUpperCase(),
          name: a.name,
        })),
        accountLabel:
          typeof credentials.account_label === "string"
            ? credentials.account_label
            : typeof credentials.institution_name === "string"
              ? `Plaid · ${credentials.institution_name}`
              : "Plaid",
        usage: {
          accounts: result.accounts,
          pages: result.pages,
          has_more: result.has_more,
          added: result.added.length,
          modified: result.modified.length,
          removed: result.removed.length,
        },
        updatedCredentials: {
          ...credentials,
          accounts: result.accounts,
          transactions_cursor: result.cursor,
        },
        healthStatus: result.has_more ? "degraded" : "healthy",
      };
    } catch (error) {
      return {
        ok: false,
        records: 0,
        error: error instanceof Error ? error.message : "Plaid sync failed",
        healthStatus: "error",
      };
    }
  },

  healthCheck: async (credentials) => {
    try {
      await getPlaidItem(String(credentials.access_token || ""));
      return {
        ok: true,
        healthStatus: "healthy",
        accountLabel:
          typeof credentials.account_label === "string"
            ? credentials.account_label
            : "Plaid",
      };
    } catch (error) {
      return {
        ok: false,
        healthStatus: "error",
        message: error instanceof Error ? error.message : "Plaid health check failed",
      };
    }
  },

  revoke: async (credentials) => {
    const accessToken = credentials.access_token;
    if (typeof accessToken !== "string" || !accessToken) return;
    await removePlaidItem(accessToken);
  },
};

export { createPlaidLinkToken, exchangePlaidPublicToken, isPlaidConfigured };
