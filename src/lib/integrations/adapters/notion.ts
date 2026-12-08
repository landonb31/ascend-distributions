import { isCredentialEncryptionConfigured } from "../credentials";
import type { IntegrationAdapter } from "../types";

function env(key: string) {
  return process.env[key]?.trim() || "";
}

async function notion(path: string, token: string, init?: RequestInit) {
  const res = await fetch(`https://api.notion.com/v1${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": "2022-06-28",
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || "Notion request failed");
  }
  return data;
}

export const notionAdapter: IntegrationAdapter = {
  providerId: "notion",
  authModes: ["oauth2", "api_key"],
  preferredAuthMode: env("NOTION_CLIENT_ID") ? "oauth2" : "api_key",
  isImplemented: true,
  isRuntimeReady: () => isCredentialEncryptionConfigured(),
  getConfigInstructions: () =>
    "OAuth: set NOTION_CLIENT_ID and NOTION_CLIENT_SECRET. API key mode: provide an internal integration secret.",
  getAuthorizeUrl: ({ redirectUri, state }) => {
    const clientId = env("NOTION_CLIENT_ID");
    if (!clientId) throw new Error("NOTION_CLIENT_ID is not configured");
    const url = new URL("https://api.notion.com/v1/oauth/authorize");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("owner", "user");
    url.searchParams.set("state", state);
    return url.toString();
  },
  exchangeCode: async ({ code, redirectUri }) => {
    const clientId = env("NOTION_CLIENT_ID");
    const clientSecret = env("NOTION_CLIENT_SECRET");
    if (!clientId || !clientSecret) throw new Error("Notion OAuth credentials missing");
    const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const res = await fetch("https://api.notion.com/v1/oauth/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
      }),
    });
    const data = (await res.json()) as {
      access_token?: string;
      workspace_name?: string;
      workspace_id?: string;
      error?: string;
    };
    if (!data.access_token) throw new Error(data.error || "Notion token exchange failed");
    return {
      auth_mode: "oauth2",
      access_token: data.access_token,
      workspace_id: data.workspace_id,
      account_label: data.workspace_name || "Notion",
    };
  },
  validateApiKey: async (input) => {
    const token = (input.access_token || input.api_key || "").trim();
    if (!token) throw new Error("Notion integration secret is required");
    const me = (await notion("/users/me", token)) as {
      name?: string;
      bot?: { workspace_name?: string };
    };
    return {
      auth_mode: "api_key",
      access_token: token,
      account_label: me.bot?.workspace_name || me.name || "Notion",
    };
  },
  sync: async (credentials) => {
    try {
      const token = String(credentials.access_token || "");
      const search = (await notion("/search", token, {
        method: "POST",
        body: JSON.stringify({ page_size: 25 }),
      })) as {
        results?: Array<{
          id: string;
          object: string;
          last_edited_time?: string;
          url?: string;
        }>;
      };
      return {
        ok: true,
        records: 0,
        syncedRecords: [],
        accountLabel:
          typeof credentials.account_label === "string" ? credentials.account_label : "Notion",
        usage: {
          objects: (search.results || []).map((r) => ({
            id: r.id,
            object: r.object,
            last_edited_time: r.last_edited_time,
            url: r.url,
          })),
          object_count: search.results?.length || 0,
        },
        healthStatus: "healthy" as const,
      };
    } catch (error) {
      return {
        ok: false,
        records: 0,
        error: error instanceof Error ? error.message : "Notion sync failed",
        healthStatus: "error" as const,
      };
    }
  },
  healthCheck: async (credentials) => {
    try {
      await notion("/users/me", String(credentials.access_token || ""));
      return {
        ok: true,
        healthStatus: "healthy",
        accountLabel:
          typeof credentials.account_label === "string" ? credentials.account_label : "Notion",
      };
    } catch (error) {
      return {
        ok: false,
        healthStatus: "error",
        message: error instanceof Error ? error.message : "Notion health check failed",
      };
    }
  },
};
