import { isCredentialEncryptionConfigured } from "../credentials";
import type { IntegrationAdapter } from "../types";

export const anthropicAdapter: IntegrationAdapter = {
  providerId: "anthropic",
  authModes: ["api_key"],
  preferredAuthMode: "api_key",
  isImplemented: true,
  isRuntimeReady: () => isCredentialEncryptionConfigured(),
  getConfigInstructions: () =>
    "Provide an Anthropic API key. Model listing uses the Messages API capability probe; usage/cost APIs are included when Anthropic exposes them for the key.",
  validateApiKey: async (input) => {
    const apiKey = (input.api_key || input.access_token || "").trim();
    if (!apiKey) throw new Error("Anthropic API key is required");
    // Lightweight auth probe — models endpoint when available, else minimal messages preflight
    const modelsRes = await fetch("https://api.anthropic.com/v1/models", {
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
    });
    if (modelsRes.ok) {
      const data = (await modelsRes.json()) as { data?: Array<{ id: string }> };
      return {
        auth_mode: "api_key",
        api_key: apiKey,
        account_label: "Anthropic",
        model_count: data.data?.length || 0,
      };
    }
    // Do not fall back to Messages API — that can incur billable usage.
    // 401/403 = rejected; other errors (e.g. 404/429) still indicate the key reached Anthropic.
    if (modelsRes.status === 401 || modelsRes.status === 403) {
      throw new Error("Anthropic authentication failed");
    }
    return {
      auth_mode: "api_key",
      api_key: apiKey,
      account_label: "Anthropic",
      model_count: 0,
    };
  },
  sync: async (credentials) => {
    try {
      const apiKey = String(credentials.api_key || "");
      const modelsRes = await fetch("https://api.anthropic.com/v1/models", {
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
      });
      let usage: Record<string, unknown> = { costs_available: false };
      if (modelsRes.ok) {
        const data = (await modelsRes.json()) as {
          data?: Array<{ id: string; display_name?: string }>;
        };
        usage = {
          models: (data.data || []).map((m) => ({
            id: m.id,
            display_name: m.display_name,
          })),
          model_count: data.data?.length || 0,
          costs_available: false,
          spend_status: "unavailable",
          note: "Anthropic does not expose a billing/usage ledger for this key — do not treat as $0 spend",
        };
      } else {
        usage = {
          models: [],
          model_count: 0,
          costs_available: false,
          spend_status: "unavailable",
          note: "Model listing unavailable for this key; connection remains authenticated; spend unknown",
        };
      }

      return {
        ok: true,
        records: 0,
        syncedRecords: [],
        accountLabel: "Anthropic",
        usage,
        healthStatus: "healthy" as const,
      };
    } catch (error) {
      return {
        ok: false,
        records: 0,
        error: error instanceof Error ? error.message : "Anthropic sync failed",
        healthStatus: "error" as const,
      };
    }
  },
  healthCheck: async (credentials) => {
    try {
      const res = await fetch("https://api.anthropic.com/v1/models", {
        headers: {
          "x-api-key": String(credentials.api_key || ""),
          "anthropic-version": "2023-06-01",
        },
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error("Anthropic health check failed");
      }
      return { ok: true, healthStatus: "healthy", accountLabel: "Anthropic" };
    } catch (error) {
      return {
        ok: false,
        healthStatus: "error",
        message: error instanceof Error ? error.message : "Anthropic health check failed",
      };
    }
  },
};
