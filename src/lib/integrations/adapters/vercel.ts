import { isCredentialEncryptionConfigured } from "../credentials";
import type { IntegrationAdapter } from "../types";

function env(key: string) {
  return process.env[key]?.trim() || "";
}

async function vercel(path: string, token: string) {
  const res = await fetch(`https://api.vercel.com${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error((data && (data.error?.message || data.message)) || "Vercel request failed");
  }
  return data;
}

export const vercelAdapter: IntegrationAdapter = {
  providerId: "vercel",
  authModes: ["oauth2", "api_key"],
  preferredAuthMode: env("VERCEL_CLIENT_ID") ? "oauth2" : "api_key",
  isImplemented: true,
  isRuntimeReady: () => isCredentialEncryptionConfigured(),
  getConfigInstructions: () =>
    "OAuth: create a Vercel OAuth App (Account → Settings → Tokens / OAuth Apps), set VERCEL_CLIENT_ID + VERCEL_CLIENT_SECRET, redirect URI /api/integrations/oauth/callback. API key mode: paste a personal access token (preferred for ASCEND metadata sync).",
  getAuthorizeUrl: ({ redirectUri, state }) => {
    const clientId = env("VERCEL_CLIENT_ID");
    if (!clientId) throw new Error("VERCEL_CLIENT_ID is not configured");
    // Official user OAuth authorize endpoint (not Integrations Marketplace install URL)
    const url = new URL("https://vercel.com/oauth/authorize");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("state", state);
    url.searchParams.set("scope", "openid email profile offline_access");
    return url.toString();
  },
  exchangeCode: async ({ code, redirectUri }) => {
    const clientId = env("VERCEL_CLIENT_ID");
    const clientSecret = env("VERCEL_CLIENT_SECRET");
    if (!clientId || !clientSecret) throw new Error("Vercel OAuth credentials missing");
    const res = await fetch("https://api.vercel.com/v2/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });
    const data = (await res.json()) as {
      access_token?: string;
      token_type?: string;
      error?: string;
    };
    if (!data.access_token) throw new Error(data.error || "Vercel token exchange failed");
    const user = (await vercel("/v2/user", data.access_token)) as {
      user?: { username?: string; email?: string };
    };
    return {
      auth_mode: "oauth2",
      access_token: data.access_token,
      account_label: user.user?.username || user.user?.email || "Vercel",
    };
  },
  validateApiKey: async (input) => {
    const token = (input.access_token || input.api_key || "").trim();
    if (!token) throw new Error("Vercel access token is required");
    const user = (await vercel("/v2/user", token)) as {
      user?: { username?: string; email?: string };
    };
    return {
      auth_mode: "api_key",
      access_token: token,
      account_label: user.user?.username || user.user?.email || "Vercel",
    };
  },
  sync: async (credentials) => {
    try {
      const token = String(credentials.access_token || "");
      const projects = (await vercel("/v9/projects?limit=50", token)) as {
        projects?: Array<{
          id: string;
          name: string;
          updatedAt?: number;
          framework?: string | null;
        }>;
      };
      const deployments = (await vercel("/v6/deployments?limit=20", token)) as {
        deployments?: Array<{
          uid: string;
          name: string;
          state?: string;
          readyState?: string;
          created?: number;
          url?: string;
        }>;
      };

      return {
        ok: true,
        records: 0,
        syncedRecords: [],
        accountLabel:
          typeof credentials.account_label === "string" ? credentials.account_label : "Vercel",
        usage: {
          projects: (projects.projects || []).map((p) => ({
            id: p.id,
            name: p.name,
            framework: p.framework,
            updated_at: p.updatedAt ? new Date(p.updatedAt).toISOString() : null,
          })),
          deployments: (deployments.deployments || []).map((d) => ({
            id: d.uid,
            name: d.name,
            state: d.readyState || d.state,
            url: d.url,
            created_at: d.created ? new Date(d.created).toISOString() : null,
          })),
        },
        healthStatus: "healthy" as const,
      };
    } catch (error) {
      return {
        ok: false,
        records: 0,
        error: error instanceof Error ? error.message : "Vercel sync failed",
        healthStatus: "error" as const,
      };
    }
  },
  healthCheck: async (credentials) => {
    try {
      const user = (await vercel("/v2/user", String(credentials.access_token || ""))) as {
        user?: { username?: string };
      };
      return {
        ok: true,
        healthStatus: "healthy",
        accountLabel: user.user?.username || "Vercel",
      };
    } catch (error) {
      return {
        ok: false,
        healthStatus: "error",
        message: error instanceof Error ? error.message : "Vercel health check failed",
      };
    }
  },
};
