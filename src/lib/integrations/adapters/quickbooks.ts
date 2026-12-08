import { isCredentialEncryptionConfigured } from "../credentials";
import type { IntegrationAdapter, SyncRecord } from "../types";

function env(key: string) {
  return process.env[key]?.trim() || "";
}

function qboBase() {
  return env("QUICKBOOKS_API_BASE") || "https://sandbox-quickbooks.api.intuit.com";
}

function tokenUrl() {
  return "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";
}

export const quickbooksAdapter: IntegrationAdapter = {
  providerId: "quickbooks",
  authModes: ["oauth2"],
  preferredAuthMode: "oauth2",
  isImplemented: true,
  isRuntimeReady: () =>
    isCredentialEncryptionConfigured() &&
    Boolean(env("QUICKBOOKS_CLIENT_ID") && env("QUICKBOOKS_CLIENT_SECRET")),
  getConfigInstructions: () =>
    "Intuit Developer → create app → Keys & credentials: QUICKBOOKS_CLIENT_ID + QUICKBOOKS_CLIENT_SECRET. Redirect URI: {APP_URL}/api/integrations/oauth/callback. Scope: com.intuit.quickbooks.accounting. Sandbox uses QUICKBOOKS_API_BASE=https://sandbox-quickbooks.api.intuit.com (default).",
  getAuthorizeUrl: ({ redirectUri, state }) => {
    const clientId = env("QUICKBOOKS_CLIENT_ID");
    if (!clientId) throw new Error("QUICKBOOKS_CLIENT_ID is not configured");
    const url = new URL("https://appcenter.intuit.com/connect/oauth2");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "com.intuit.quickbooks.accounting");
    url.searchParams.set("state", state);
    return url.toString();
  },
  exchangeCode: async ({ code, redirectUri }) => {
    const clientId = env("QUICKBOOKS_CLIENT_ID");
    const clientSecret = env("QUICKBOOKS_CLIENT_SECRET");
    if (!clientId || !clientSecret) throw new Error("QuickBooks OAuth credentials missing");
    const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    });
    const res = await fetch(tokenUrl(), {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body,
    });
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      x_refresh_token_expires_in?: number;
      error?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new Error(data.error || "QuickBooks token exchange failed");
    }
    return {
      auth_mode: "oauth2",
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + (data.expires_in || 3600) * 1000,
      realm_id: undefined, // filled from OAuth callback query realmId via metadata merge
    };
  },
  refreshToken: async (credentials) => {
    const clientId = env("QUICKBOOKS_CLIENT_ID");
    const clientSecret = env("QUICKBOOKS_CLIENT_SECRET");
    const refresh = String(credentials.refresh_token || "");
    if (!clientId || !clientSecret || !refresh) throw new Error("QuickBooks refresh unavailable");
    const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const res = await fetch(tokenUrl(), {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refresh,
      }),
    });
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new Error(data.error || "QuickBooks token refresh failed");
    }
    return {
      ...credentials,
      access_token: data.access_token,
      refresh_token: data.refresh_token || refresh,
      expires_at: Date.now() + (data.expires_in || 3600) * 1000,
    };
  },
  sync: async (credentials) => {
    try {
      const realmId = String(credentials.realm_id || "");
      const accessToken = String(credentials.access_token || "");
      if (!realmId || !accessToken) throw new Error("QuickBooks realm_id and access_token required");

      const query = encodeURIComponent("select * from Purchase maxresults 50");
      const res = await fetch(`${qboBase()}/v3/company/${realmId}/query?query=${query}`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
      });
      const data = (await res.json()) as {
        QueryResponse?: {
          Purchase?: Array<{
            Id: string;
            TotalAmt: number;
            TxnDate: string;
            PrivateNote?: string;
            CurrencyRef?: { value?: string };
          }>;
        };
        Fault?: { Error?: Array<{ Message?: string }> };
      };
      if (!res.ok) {
        throw new Error(data.Fault?.Error?.[0]?.Message || "QuickBooks sync failed");
      }

      const syncedRecords: SyncRecord[] = (data.QueryResponse?.Purchase || []).map((row) => ({
        externalId: `qbo_purchase_${row.Id}`,
        type: "expense" as const,
        amount: Math.abs(Number(row.TotalAmt) || 0),
        currency: (row.CurrencyRef?.value || "USD").toUpperCase(),
        category: "quickbooks_purchase",
        description: row.PrivateNote || `QuickBooks purchase ${row.Id}`,
        occurredAt: new Date(row.TxnDate).toISOString(),
        metadata: { provider: "quickbooks", realm_id: realmId },
      }));

      return {
        ok: true,
        records: syncedRecords.length,
        syncedRecords,
        accountLabel: `QuickBooks (${realmId})`,
        healthStatus: "healthy" as const,
      };
    } catch (error) {
      return {
        ok: false,
        records: 0,
        error: error instanceof Error ? error.message : "QuickBooks sync failed",
        healthStatus: "error" as const,
      };
    }
  },
  healthCheck: async (credentials) => {
    try {
      const realmId = String(credentials.realm_id || "");
      const accessToken = String(credentials.access_token || "");
      if (!realmId || !accessToken) throw new Error("Missing QuickBooks credentials");
      const res = await fetch(`${qboBase()}/v3/company/${realmId}/companyinfo/${realmId}`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
      });
      if (!res.ok) throw new Error("QuickBooks company info request failed");
      return { ok: true, healthStatus: "healthy", accountLabel: `QuickBooks (${realmId})` };
    } catch (error) {
      return {
        ok: false,
        healthStatus: "error",
        message: error instanceof Error ? error.message : "QuickBooks health check failed",
      };
    }
  },
};
