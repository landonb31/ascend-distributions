import { isCredentialEncryptionConfigured } from "../credentials";
import type { IntegrationAdapter, SyncRecord } from "../types";

function env(key: string) {
  return process.env[key]?.trim() || "";
}

function paypalBase() {
  return env("PAYPAL_API_BASE") || "https://api-m.sandbox.paypal.com";
}

async function getAccessToken(clientId: string, clientSecret: string) {
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const res = await fetch(`${paypalBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || "PayPal authentication failed");
  }
  return {
    access_token: data.access_token,
    expires_at: Date.now() + (data.expires_in || 32000) * 1000,
  };
}

function resolveCreds(credentials: Record<string, unknown>) {
  const clientId =
    (typeof credentials.client_id === "string" && credentials.client_id) ||
    env("PAYPAL_CLIENT_ID");
  const clientSecret =
    (typeof credentials.client_secret === "string" && credentials.client_secret) ||
    env("PAYPAL_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    throw new Error("PayPal client_id and client_secret are required");
  }
  return { clientId, clientSecret };
}

export const paypalAdapter: IntegrationAdapter = {
  providerId: "paypal",
  // Client-credentials only for now — do not advertise unimplemented user OAuth.
  authModes: ["api_key"],
  preferredAuthMode: "api_key",
  isImplemented: true,
  isRuntimeReady: () => isCredentialEncryptionConfigured(),
  getConfigInstructions: () =>
    "Provide a PayPal REST app client ID and secret (sandbox for testing). Optional platform defaults: PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_API_BASE.",
  validateApiKey: async (input) => {
    const clientId = (input.client_id || input.api_key || "").trim();
    const clientSecret = (input.client_secret || input.api_secret || "").trim();
    if (!clientId || !clientSecret) {
      throw new Error("PayPal client_id and client_secret are required");
    }
    const token = await getAccessToken(clientId, clientSecret);
    return {
      auth_mode: "api_key",
      client_id: clientId,
      client_secret: clientSecret,
      access_token: token.access_token,
      expires_at: token.expires_at,
      account_label: `PayPal (${clientId.slice(0, 8)}…)`,
    };
  },
  refreshToken: async (credentials) => {
    const { clientId, clientSecret } = resolveCreds(credentials);
    const token = await getAccessToken(clientId, clientSecret);
    return { ...credentials, ...token };
  },
  sync: async (credentials) => {
    try {
      let accessToken = typeof credentials.access_token === "string" ? credentials.access_token : "";
      if (!accessToken || (typeof credentials.expires_at === "number" && credentials.expires_at < Date.now() + 60_000)) {
        const { clientId, clientSecret } = resolveCreds(credentials);
        const token = await getAccessToken(clientId, clientSecret);
        accessToken = token.access_token;
      }

      const end = new Date();
      const start = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const url = new URL(`${paypalBase()}/v1/reporting/transactions`);
      url.searchParams.set("start_date", start.toISOString());
      url.searchParams.set("end_date", end.toISOString());
      url.searchParams.set("fields", "all");
      url.searchParams.set("page_size", "100");

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      });
      const data = (await res.json()) as {
        transaction_details?: Array<{
          transaction_info?: {
            transaction_id?: string;
            transaction_amount?: { value?: string; currency_code?: string };
            transaction_initiation_date?: string;
            transaction_status?: string;
            transaction_subject?: string;
            transaction_event_code?: string;
          };
        }>;
        message?: string;
      };
      if (!res.ok) {
        throw new Error(data.message || "PayPal transaction sync failed");
      }

      const syncedRecords: SyncRecord[] = [];
      for (const row of data.transaction_details || []) {
        const info = row.transaction_info;
        if (!info?.transaction_id || !info.transaction_amount?.value) continue;
        const amount = Math.abs(Number(info.transaction_amount.value));
        if (!Number.isFinite(amount)) continue;
        const negative = Number(info.transaction_amount.value) < 0;
        syncedRecords.push({
          externalId: `paypal_${info.transaction_id}`,
          type: negative ? "expense" : "income",
          amount,
          currency: (info.transaction_amount.currency_code || "USD").toUpperCase(),
          category: info.transaction_event_code || "paypal",
          description: info.transaction_subject || `PayPal ${info.transaction_id}`,
          occurredAt: info.transaction_initiation_date || new Date().toISOString(),
          metadata: { provider: "paypal", status: info.transaction_status },
        });
      }

      return {
        ok: true,
        records: syncedRecords.length,
        syncedRecords,
        accountLabel:
          typeof credentials.account_label === "string" ? credentials.account_label : "PayPal",
        healthStatus: "healthy" as const,
      };
    } catch (error) {
      return {
        ok: false,
        records: 0,
        error: error instanceof Error ? error.message : "PayPal sync failed",
        healthStatus: "error" as const,
      };
    }
  },
  healthCheck: async (credentials) => {
    try {
      const { clientId, clientSecret } = resolveCreds(credentials);
      await getAccessToken(clientId, clientSecret);
      return {
        ok: true,
        healthStatus: "healthy",
        accountLabel:
          typeof credentials.account_label === "string" ? credentials.account_label : "PayPal",
      };
    } catch (error) {
      return {
        ok: false,
        healthStatus: "error",
        message: error instanceof Error ? error.message : "PayPal health check failed",
      };
    }
  },
};
