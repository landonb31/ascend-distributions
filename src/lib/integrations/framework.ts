import { INTEGRATION_CATALOG, type IntegrationProvider } from "./catalog";
import { ADAPTER_BY_ID } from "./adapters";
import type { IntegrationAdapter, IntegrationAuthMode } from "./types";

export type { IntegrationAuthMode, IntegrationAdapter } from "./types";

export type MarketplaceProvider = IntegrationProvider & {
  authMode: IntegrationAuthMode;
  authModes: IntegrationAuthMode[];
  runtimeReady: boolean;
  /** True when OAuth client credentials exist for this provider. */
  oauthReady: boolean;
  /** True when an API-key / credential form path is usable. */
  apiKeyReady: boolean;
  configInstructions: string;
  statusLabel: "Available" | "Awaiting configuration";
};

function env(name: string) {
  return (process.env[name] || "").trim();
}

/** Platform OAuth app readiness — independent of per-tenant API-key connect. */
export function isProviderOAuthConfigured(providerId: string): boolean {
  switch (providerId) {
    case "stripe":
      return Boolean(env("STRIPE_CONNECT_CLIENT_ID"));
    case "shopify":
      return Boolean(env("SHOPIFY_API_KEY") && env("SHOPIFY_API_SECRET"));
    case "github":
      return Boolean(env("GITHUB_CLIENT_ID") && env("GITHUB_CLIENT_SECRET"));
    case "vercel":
      return Boolean(env("VERCEL_CLIENT_ID") && env("VERCEL_CLIENT_SECRET"));
    case "notion":
      return Boolean(env("NOTION_CLIENT_ID") && env("NOTION_CLIENT_SECRET"));
    case "quickbooks":
      return Boolean(env("QUICKBOOKS_CLIENT_ID") && env("QUICKBOOKS_CLIENT_SECRET"));
    case "google_workspace":
      return Boolean(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));
    default:
      return false;
  }
}

export function getIntegrationAdapter(providerId: string): IntegrationAdapter | null {
  return ADAPTER_BY_ID[providerId] || null;
}

export function getMarketplaceProviders(): MarketplaceProvider[] {
  return INTEGRATION_CATALOG.map((provider) => {
    const adapter = ADAPTER_BY_ID[provider.id];
    const runtimeReady = Boolean(adapter?.isImplemented && adapter.isRuntimeReady());
    const authModes = adapter?.authModes || [];
    const oauthReady =
      runtimeReady && authModes.includes("oauth2") && isProviderOAuthConfigured(provider.id);
    const apiKeyReady = runtimeReady && authModes.includes("api_key");
    return {
      ...provider,
      isImplemented: Boolean(adapter?.isImplemented),
      authMode: adapter?.preferredAuthMode || "api_key",
      authModes,
      runtimeReady,
      oauthReady,
      apiKeyReady,
      configInstructions: adapter?.getConfigInstructions() || "Adapter not registered.",
      statusLabel: runtimeReady ? "Available" : "Awaiting configuration",
    };
  });
}
