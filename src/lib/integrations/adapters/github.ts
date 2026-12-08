import { isCredentialEncryptionConfigured } from "../credentials";
import type { IntegrationAdapter } from "../types";

function env(key: string) {
  return process.env[key]?.trim() || "";
}

async function gh(path: string, token: string) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "ASCEND-Integrations",
    },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      (data && (data.message as string)) || `GitHub request failed (${res.status})`
    );
  }
  return data;
}

export const githubAdapter: IntegrationAdapter = {
  providerId: "github",
  authModes: ["oauth2", "api_key"],
  preferredAuthMode: env("GITHUB_CLIENT_ID") ? "oauth2" : "api_key",
  isImplemented: true,
  isRuntimeReady: () => isCredentialEncryptionConfigured(),
  getConfigInstructions: () =>
    "OAuth: set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET. API key mode: provide a fine-grained or classic PAT with repo read access.",
  getAuthorizeUrl: ({ redirectUri, state }) => {
    const clientId = env("GITHUB_CLIENT_ID");
    if (!clientId) throw new Error("GITHUB_CLIENT_ID is not configured");
    const url = new URL("https://github.com/login/oauth/authorize");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("scope", "read:user repo");
    url.searchParams.set("state", state);
    return url.toString();
  },
  exchangeCode: async ({ code, redirectUri }) => {
    const clientId = env("GITHUB_CLIENT_ID");
    const clientSecret = env("GITHUB_CLIENT_SECRET");
    if (!clientId || !clientSecret) throw new Error("GitHub OAuth credentials missing");
    const res = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });
    const data = (await res.json()) as {
      access_token?: string;
      scope?: string;
      error_description?: string;
    };
    if (!data.access_token) {
      throw new Error(data.error_description || "GitHub token exchange failed");
    }
    const user = (await gh("/user", data.access_token)) as { login?: string };
    return {
      auth_mode: "oauth2",
      access_token: data.access_token,
      scope: data.scope,
      account_label: user.login || "GitHub",
    };
  },
  validateApiKey: async (input) => {
    const token = (input.access_token || input.api_key || "").trim();
    if (!token) throw new Error("GitHub access token is required");
    const user = (await gh("/user", token)) as { login?: string };
    return {
      auth_mode: "api_key",
      access_token: token,
      account_label: user.login || "GitHub",
    };
  },
  sync: async (credentials) => {
    try {
      const token = String(credentials.access_token || "");
      const user = (await gh("/user", token)) as { login?: string };

      type GhRepo = {
        id: number;
        full_name: string;
        private: boolean;
        updated_at: string;
        language: string | null;
        default_branch: string;
      };

      const repos: GhRepo[] = [];
      const seen = new Set<number>();
      const perPage = 50;
      const maxPages = 10;

      for (let page = 1; page <= maxPages; page++) {
        const batch = (await gh(
          `/user/repos?per_page=${perPage}&page=${page}&sort=updated&affiliation=owner,collaborator,organization_member`,
          token
        )) as GhRepo[];
        if (!Array.isArray(batch) || batch.length === 0) break;
        for (const r of batch) {
          if (seen.has(r.id)) continue;
          seen.add(r.id);
          repos.push(r);
        }
        if (batch.length < perPage) break;
      }

      return {
        ok: true,
        records: 0,
        syncedRecords: [],
        accountLabel: user.login || "GitHub",
        usage: {
          repositories: repos.map((r) => ({
            id: r.id,
            name: r.full_name,
            private: r.private,
            updated_at: r.updated_at,
            language: r.language,
            default_branch: r.default_branch,
          })),
          repository_count: repos.length,
          // Metadata-only sync — no fabricated dollar amounts
          billing_available: false,
        },
        healthStatus: "healthy" as const,
      };
    } catch (error) {
      return {
        ok: false,
        records: 0,
        error: error instanceof Error ? error.message : "GitHub sync failed",
        healthStatus: "error" as const,
      };
    }
  },
  healthCheck: async (credentials) => {
    try {
      const user = (await gh("/user", String(credentials.access_token || ""))) as {
        login?: string;
      };
      return {
        ok: true,
        healthStatus: "healthy",
        accountLabel: user.login || "GitHub",
      };
    } catch (error) {
      return {
        ok: false,
        healthStatus: "error",
        message: error instanceof Error ? error.message : "GitHub health check failed",
      };
    }
  },
};
