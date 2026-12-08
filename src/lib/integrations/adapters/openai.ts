import { isCredentialEncryptionConfigured } from "../credentials";
import type { IntegrationAdapter, SyncRecord } from "../types";

export const openaiAdapter: IntegrationAdapter = {
  providerId: "openai",
  authModes: ["api_key"],
  preferredAuthMode: "api_key",
  isImplemented: true,
  isRuntimeReady: () => isCredentialEncryptionConfigured(),
  getConfigInstructions: () =>
    "Provide an OpenAI API key. Usage and cost endpoints require a key with billing/usage permissions when available.",
  validateApiKey: async (input) => {
    const apiKey = (input.api_key || input.access_token || "").trim();
    if (!apiKey) throw new Error("OpenAI API key is required");
    const res = await fetch("https://api.openai.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new Error(body.error?.message || "OpenAI authentication failed");
    }
    const data = (await res.json()) as { data?: Array<{ id: string }> };
    return {
      auth_mode: "api_key",
      api_key: apiKey,
      account_label: "OpenAI",
      model_count: data.data?.length || 0,
    };
  },
  sync: async (credentials) => {
    try {
      const apiKey = String(credentials.api_key || "");
      const modelsRes = await fetch("https://api.openai.com/v1/models", {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!modelsRes.ok) throw new Error("Failed to list OpenAI models");
      const models = (await modelsRes.json()) as { data?: Array<{ id: string; owned_by?: string }> };

      // Costs API (may be unavailable depending on key permissions)
      let usage: Record<string, unknown> = {
        models: (models.data || []).slice(0, 50).map((m) => ({
          id: m.id,
          owned_by: m.owned_by,
        })),
        model_count: models.data?.length || 0,
      };
      const syncedRecords: SyncRecord[] = [];

      const end = new Date();
      const start = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const costsRes = await fetch(
        `https://api.openai.com/v1/organization/costs?start_time=${Math.floor(start.getTime() / 1000)}&end_time=${Math.floor(end.getTime() / 1000)}&bucket_width=1d`,
        { headers: { Authorization: `Bearer ${apiKey}` } }
      );
      if (costsRes.ok) {
        const costs = (await costsRes.json()) as {
          data?: Array<{
            start_time?: number;
            results?: Array<{ amount?: { value?: number; currency?: string } }>;
          }>;
        };
        let observedSpend = 0;
        for (const bucket of costs.data || []) {
          const amount = bucket.results?.[0]?.amount?.value;
          const currency = bucket.results?.[0]?.amount?.currency || "USD";
          if (typeof amount !== "number" || !bucket.start_time) continue;
          observedSpend += Math.abs(amount);
          syncedRecords.push({
            externalId: `openai_cost_${bucket.start_time}`,
            type: "expense",
            amount: Math.abs(amount),
            currency: currency.toUpperCase(),
            category: "openai_api",
            description: "OpenAI API spend",
            occurredAt: new Date(bucket.start_time * 1000).toISOString(),
            metadata: { provider: "openai" },
          });
        }
        usage = {
          ...usage,
          costs_available: true,
          // Explicit: empty buckets mean reported zero, not "unknown"
          spend_status: syncedRecords.length === 0 ? "zero_reported" : "has_spend",
          observed_spend: observedSpend,
        };
      } else {
        usage = {
          ...usage,
          costs_available: false,
          spend_status: "unavailable",
          note: "Billing/costs API not permitted for this key — do not treat as $0 spend",
        };
      }

      return {
        ok: true,
        records: syncedRecords.length,
        syncedRecords,
        accountLabel: "OpenAI",
        usage,
        healthStatus: "healthy" as const,
      };
    } catch (error) {
      return {
        ok: false,
        records: 0,
        error: error instanceof Error ? error.message : "OpenAI sync failed",
        healthStatus: "error" as const,
      };
    }
  },
  healthCheck: async (credentials) => {
    try {
      const res = await fetch("https://api.openai.com/v1/models", {
        headers: { Authorization: `Bearer ${credentials.api_key}` },
      });
      if (!res.ok) throw new Error("OpenAI health check failed");
      return { ok: true, healthStatus: "healthy", accountLabel: "OpenAI" };
    } catch (error) {
      return {
        ok: false,
        healthStatus: "error",
        message: error instanceof Error ? error.message : "OpenAI health check failed",
      };
    }
  },
};
