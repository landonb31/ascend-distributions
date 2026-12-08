import { isCredentialEncryptionConfigured } from "../credentials";
import type { IntegrationAdapter, SyncRecord } from "../types";

function normalizeStoreUrl(url: string) {
  return url.replace(/\/$/, "");
}

export const woocommerceAdapter: IntegrationAdapter = {
  providerId: "woocommerce",
  authModes: ["api_key"],
  preferredAuthMode: "api_key",
  isImplemented: true,
  isRuntimeReady: () => isCredentialEncryptionConfigured(),
  getConfigInstructions: () =>
    "Provide store URL plus WooCommerce REST consumer key and consumer secret (Read permissions).",
  validateApiKey: async (input) => {
    const storeUrl = normalizeStoreUrl((input.store_url || input.shop || "").trim());
    const key = (input.consumer_key || input.api_key || "").trim();
    const secret = (input.consumer_secret || input.api_secret || "").trim();
    if (!storeUrl || !key || !secret) {
      throw new Error("WooCommerce store_url, consumer_key, and consumer_secret are required");
    }
    const auth = Buffer.from(`${key}:${secret}`).toString("base64");
    const res = await fetch(`${storeUrl}/wp-json/wc/v3/system_status`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    if (!res.ok) {
      // Fallback: list orders with per_page=1 as auth probe
      const probe = await fetch(`${storeUrl}/wp-json/wc/v3/orders?per_page=1`, {
        headers: { Authorization: `Basic ${auth}` },
      });
      if (!probe.ok) throw new Error("WooCommerce authentication failed");
    }
    return {
      auth_mode: "api_key",
      store_url: storeUrl,
      consumer_key: key,
      consumer_secret: secret,
      account_label: storeUrl.replace(/^https?:\/\//, ""),
    };
  },
  sync: async (credentials) => {
    try {
      const storeUrl = String(credentials.store_url || "");
      const key = String(credentials.consumer_key || "");
      const secret = String(credentials.consumer_secret || "");
      const auth = Buffer.from(`${key}:${secret}`).toString("base64");

      type WooOrder = {
        id: number;
        total: string;
        currency: string;
        status: string;
        date_created_gmt?: string;
        date_created?: string;
        number?: string;
        refunds?: Array<{ id: number; total: string }>;
      };

      const syncedRecords: SyncRecord[] = [];
      const seenOrderIds = new Set<number>();
      const seenRefundIds = new Set<number>();
      const perPage = 50;
      const maxPages = 20; // hard cap — never invent pages beyond API

      for (let page = 1; page <= maxPages; page++) {
        const res = await fetch(
          `${storeUrl}/wp-json/wc/v3/orders?per_page=${perPage}&page=${page}&orderby=date&order=desc`,
          { headers: { Authorization: `Basic ${auth}` } }
        );
        const data = (await res.json()) as WooOrder[] | { message?: string };
        if (!res.ok || !Array.isArray(data)) {
          throw new Error(
            !Array.isArray(data) ? data.message || "WooCommerce sync failed" : "WooCommerce sync failed"
          );
        }
        if (data.length === 0) break;

        for (const order of data) {
          if (seenOrderIds.has(order.id)) continue;
          seenOrderIds.add(order.id);
          syncedRecords.push({
            externalId: `woo_order_${order.id}`,
            type: "income",
            amount: Math.abs(Number(order.total) || 0),
            currency: (order.currency || "USD").toUpperCase(),
            category: "woocommerce_order",
            description: `Order #${order.number || order.id}`,
            occurredAt: new Date(
              order.date_created_gmt || order.date_created || Date.now()
            ).toISOString(),
            metadata: { provider: "woocommerce", status: order.status, store_url: storeUrl },
          });
          for (const refund of order.refunds || []) {
            if (seenRefundIds.has(refund.id)) continue;
            seenRefundIds.add(refund.id);
            const amount = Math.abs(Number(refund.total) || 0);
            if (amount <= 0) continue;
            syncedRecords.push({
              externalId: `woo_refund_${refund.id}`,
              type: "expense",
              amount,
              currency: (order.currency || "USD").toUpperCase(),
              category: "woocommerce_refund",
              description: `Refund for order #${order.number || order.id}`,
              occurredAt: new Date(
                order.date_created_gmt || order.date_created || Date.now()
              ).toISOString(),
              metadata: { provider: "woocommerce", order_id: order.id },
            });
          }
        }

        const totalPages = Number(res.headers.get("x-wp-totalpages") || "0");
        if (totalPages > 0 ? page >= totalPages : data.length < perPage) break;
      }

      return {
        ok: true,
        records: syncedRecords.length,
        syncedRecords,
        accountLabel:
          typeof credentials.account_label === "string"
            ? credentials.account_label
            : storeUrl.replace(/^https?:\/\//, ""),
        healthStatus: "healthy" as const,
      };
    } catch (error) {
      return {
        ok: false,
        records: 0,
        error: error instanceof Error ? error.message : "WooCommerce sync failed",
        healthStatus: "error" as const,
      };
    }
  },
  healthCheck: async (credentials) => {
    try {
      const storeUrl = String(credentials.store_url || "");
      const auth = Buffer.from(
        `${credentials.consumer_key}:${credentials.consumer_secret}`
      ).toString("base64");
      const res = await fetch(`${storeUrl}/wp-json/wc/v3/orders?per_page=1`, {
        headers: { Authorization: `Basic ${auth}` },
      });
      if (!res.ok) throw new Error("WooCommerce health check failed");
      return {
        ok: true,
        healthStatus: "healthy",
        accountLabel:
          typeof credentials.account_label === "string"
            ? credentials.account_label
            : storeUrl.replace(/^https?:\/\//, ""),
      };
    } catch (error) {
      return {
        ok: false,
        healthStatus: "error",
        message: error instanceof Error ? error.message : "WooCommerce health check failed",
      };
    }
  },
};
