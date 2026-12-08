import { isCredentialEncryptionConfigured } from "../credentials";
import type { IntegrationAdapter } from "../types";

export const supabaseAdapter: IntegrationAdapter = {
  providerId: "supabase",
  authModes: ["api_key"],
  preferredAuthMode: "api_key",
  isImplemented: true,
  isRuntimeReady: () => isCredentialEncryptionConfigured(),
  getConfigInstructions: () =>
    "Provide a Supabase project URL and service role or management access token. Management API token (from supabase.com account) enables project listing.",
  validateApiKey: async (input) => {
    const accessToken = (input.access_token || input.api_key || "").trim();
    const projectUrl = (input.project_url || input.store_url || "").trim().replace(/\/$/, "");
    const anonOrService = (input.supabase_key || input.service_role_key || "").trim();

    if (accessToken) {
      const res = await fetch("https://api.supabase.com/v1/projects", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error("Supabase management token authentication failed");
      const projects = (await res.json()) as Array<{ id: string; name: string; region?: string }>;
      return {
        auth_mode: "api_key",
        access_token: accessToken,
        account_label: projects[0]?.name
          ? `Supabase (${projects.length} projects)`
          : "Supabase",
      };
    }

    if (projectUrl && anonOrService) {
      const res = await fetch(`${projectUrl}/rest/v1/`, {
        headers: {
          apikey: anonOrService,
          Authorization: `Bearer ${anonOrService}`,
        },
      });
      // 200 or 404 from PostgREST root both indicate auth accepted for many projects
      if (res.status === 401 || res.status === 403) {
        throw new Error("Supabase project key authentication failed");
      }
      return {
        auth_mode: "api_key",
        project_url: projectUrl,
        supabase_key: anonOrService,
        account_label: projectUrl.replace(/^https?:\/\//, "").split(".")[0] || "Supabase project",
      };
    }

    throw new Error(
      "Provide a Supabase management access_token, or project_url + supabase_key"
    );
  },
  sync: async (credentials) => {
    try {
      if (typeof credentials.access_token === "string") {
        const res = await fetch("https://api.supabase.com/v1/projects", {
          headers: { Authorization: `Bearer ${credentials.access_token}` },
        });
        if (!res.ok) throw new Error("Failed to list Supabase projects");
        const projects = (await res.json()) as Array<{
          id: string;
          name: string;
          region?: string;
          status?: string;
        }>;
        return {
          ok: true,
          records: 0,
          syncedRecords: [],
          accountLabel:
            typeof credentials.account_label === "string" ? credentials.account_label : "Supabase",
          usage: {
            projects: projects.map((p) => ({
              id: p.id,
              name: p.name,
              region: p.region,
              status: p.status,
            })),
            project_count: projects.length,
          },
          healthStatus: "healthy" as const,
        };
      }

      const projectUrl = String(credentials.project_url || "");
      const key = String(credentials.supabase_key || "");
      const res = await fetch(`${projectUrl}/rest/v1/`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error("Supabase project unreachable");
      }
      return {
        ok: true,
        records: 0,
        syncedRecords: [],
        accountLabel:
          typeof credentials.account_label === "string" ? credentials.account_label : "Supabase",
        usage: { project_url: projectUrl, reachable: true },
        healthStatus: "healthy" as const,
      };
    } catch (error) {
      return {
        ok: false,
        records: 0,
        error: error instanceof Error ? error.message : "Supabase sync failed",
        healthStatus: "error" as const,
      };
    }
  },
  healthCheck: async (credentials) => {
    try {
      if (typeof credentials.access_token === "string") {
        const res = await fetch("https://api.supabase.com/v1/projects", {
          headers: { Authorization: `Bearer ${credentials.access_token}` },
        });
        if (!res.ok) throw new Error("Supabase health check failed");
      } else {
        const res = await fetch(`${credentials.project_url}/rest/v1/`, {
          headers: {
            apikey: String(credentials.supabase_key),
            Authorization: `Bearer ${credentials.supabase_key}`,
          },
        });
        if (res.status === 401 || res.status === 403) {
          throw new Error("Supabase health check failed");
        }
      }
      return {
        ok: true,
        healthStatus: "healthy",
        accountLabel:
          typeof credentials.account_label === "string" ? credentials.account_label : "Supabase",
      };
    } catch (error) {
      return {
        ok: false,
        healthStatus: "error",
        message: error instanceof Error ? error.message : "Supabase health check failed",
      };
    }
  },
};
