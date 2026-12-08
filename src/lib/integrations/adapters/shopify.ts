import { isCredentialEncryptionConfigured } from "../credentials";
import type { IntegrationAdapter, SyncRecord } from "../types";
import {
  isValidShopifyShopDomain,
  normalizeShopifyShop,
  verifyShopifyOAuthHmac,
} from "./shopify-oauth";

export { isValidShopifyShopDomain, normalizeShopifyShop, verifyShopifyOAuthHmac };

function env(key: string) {
  return process.env[key]?.trim() || "";
}

function normalizeShop(shop: string) {
  return normalizeShopifyShop(shop);
}

export const shopifyAdapter: IntegrationAdapter = {
  providerId: "shopify",
  authModes: ["oauth2", "api_key"],
  preferredAuthMode: env("SHOPIFY_API_KEY") ? "oauth2" : "api_key",
  isImplemented: true,
  isRuntimeReady: () => isCredentialEncryptionConfigured(),
  getConfigInstructions: () =>
    "OAuth: set SHOPIFY_API_KEY and SHOPIFY_API_SECRET. API key mode: provide shop domain + Admin API access token (read_orders).",
  getAuthorizeUrl: ({ redirectUri, state, metadata }) => {
    const apiKey = env("SHOPIFY_API_KEY");
    const shop = metadata?.shop ? normalizeShop(String(metadata.shop)) : "";
    if (!apiKey) throw new Error("SHOPIFY_API_KEY is not configured");
    if (!shop) throw new Error("Shopify shop domain is required");
    if (!isValidShopifyShopDomain(shop)) throw new Error("Invalid Shopify shop domain");
    const scopes = "read_orders,read_products";
    return `https://${shop}/admin/oauth/authorize?client_id=${encodeURIComponent(apiKey)}&scope=${encodeURIComponent(scopes)}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}`;
  },
  exchangeCode: async ({ code, redirectUri, metadata }) => {
    const apiKey = env("SHOPIFY_API_KEY");
    const apiSecret = env("SHOPIFY_API_SECRET");
    const shop = metadata?.shop ? normalizeShop(String(metadata.shop)) : "";
    if (!apiKey || !apiSecret || !shop) throw new Error("Shopify OAuth configuration incomplete");
    if (!isValidShopifyShopDomain(shop)) throw new Error("Invalid Shopify shop domain");
    const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: apiKey,
        client_secret: apiSecret,
        code,
      }),
    });
    const data = (await res.json()) as {
      access_token?: string;
      scope?: string;
      error?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new Error(data.error || "Shopify token exchange failed");
    }
    return {
      auth_mode: "oauth2",
      access_token: data.access_token,
      scope: data.scope,
      shop,
      redirect_uri: redirectUri,
      account_label: shop,
    };
  },
  validateApiKey: async (input) => {
    const shop = normalizeShop((input.shop || input.store_url || "").trim());
    const token = (input.access_token || input.api_key || "").trim();
    if (!shop || !token) throw new Error("Shopify shop and access_token are required");
    const res = await fetch(`https://${shop}/admin/api/2024-10/shop.json`, {
      headers: { "X-Shopify-Access-Token": token },
    });
    const data = (await res.json()) as { shop?: { name?: string; domain?: string }; errors?: string };
    if (!res.ok || !data.shop) {
      throw new Error(data.errors || "Shopify authentication failed");
    }
    return {
      auth_mode: "api_key",
      access_token: token,
      shop,
      account_label: data.shop.name || data.shop.domain || shop,
    };
  },
  sync: async (credentials) => {
    try {
      const shop = String(credentials.shop || "");
      const token = String(credentials.access_token || "");
      if (!shop || !token) throw new Error("Shopify credentials incomplete");

      type ShopifyOrder = {
        id: number;
        name: string;
        total_price: string;
        currency: string;
        financial_status?: string;
        created_at: string;
        refunds?: Array<{
          id: number;
          created_at: string;
          transactions?: Array<{ amount: string }>;
        }>;
      };

      const syncedRecords: SyncRecord[] = [];
      const seenOrderIds = new Set<number>();
      const seenRefundIds = new Set<number>();
      const limit = 100;
      const maxPages = 20;
      let pageInfo: string | null = null;

      for (let page = 0; page < maxPages; page++) {
        const url = new URL(`https://${shop}/admin/api/2024-10/orders.json`);
        url.searchParams.set("limit", String(limit));
        // Cursor pages may only send page_info + limit (Shopify Admin API rule)
        if (pageInfo) {
          url.searchParams.set("page_info", pageInfo);
        } else {
          url.searchParams.set("status", "any");
        }

        const res = await fetch(url.toString(), {
          headers: { "X-Shopify-Access-Token": token },
        });
        const data = (await res.json()) as { orders?: ShopifyOrder[]; errors?: string };
        if (!res.ok) throw new Error(data.errors || "Shopify order sync failed");

        const orders = data.orders || [];
        for (const order of orders) {
          if (seenOrderIds.has(order.id)) continue;
          seenOrderIds.add(order.id);
          const amount = Math.abs(Number(order.total_price) || 0);
          syncedRecords.push({
            externalId: `shopify_order_${order.id}`,
            type: "income",
            amount,
            currency: (order.currency || "USD").toUpperCase(),
            category: "shopify_order",
            description: `Order ${order.name}`,
            occurredAt: order.created_at,
            metadata: {
              provider: "shopify",
              financial_status: order.financial_status,
              shop,
            },
          });
          for (const refund of order.refunds || []) {
            if (seenRefundIds.has(refund.id)) continue;
            seenRefundIds.add(refund.id);
            const refundAmount = (refund.transactions || []).reduce(
              (sum, t) => sum + Math.abs(Number(t.amount) || 0),
              0
            );
            if (refundAmount <= 0) continue;
            syncedRecords.push({
              externalId: `shopify_refund_${refund.id}`,
              type: "expense",
              amount: refundAmount,
              currency: (order.currency || "USD").toUpperCase(),
              category: "shopify_refund",
              description: `Refund for ${order.name}`,
              occurredAt: refund.created_at,
              metadata: { provider: "shopify", order_id: order.id, shop },
            });
          }
        }

        const link = res.headers.get("link") || "";
        const next = link.match(/<([^>]+)>;\s*rel="next"/i);
        if (!next) break;
        try {
          pageInfo = new URL(next[1]).searchParams.get("page_info");
        } catch {
          pageInfo = null;
        }
        if (!pageInfo || orders.length === 0) break;
      }

      return {
        ok: true,
        records: syncedRecords.length,
        syncedRecords,
        accountLabel:
          typeof credentials.account_label === "string" ? credentials.account_label : shop,
        healthStatus: "healthy" as const,
      };
    } catch (error) {
      return {
        ok: false,
        records: 0,
        error: error instanceof Error ? error.message : "Shopify sync failed",
        healthStatus: "error" as const,
      };
    }
  },
  healthCheck: async (credentials) => {
    try {
      const shop = String(credentials.shop || "");
      const token = String(credentials.access_token || "");
      const res = await fetch(`https://${shop}/admin/api/2024-10/shop.json`, {
        headers: { "X-Shopify-Access-Token": token },
      });
      if (!res.ok) throw new Error("Shopify health check failed");
      return {
        ok: true,
        healthStatus: "healthy",
        accountLabel:
          typeof credentials.account_label === "string" ? credentials.account_label : shop,
      };
    } catch (error) {
      return {
        ok: false,
        healthStatus: "error",
        message: error instanceof Error ? error.message : "Shopify health check failed",
      };
    }
  },
};
