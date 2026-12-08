import { afterEach, describe, expect, it } from "vitest";
import { getMarketplaceProviders, getIntegrationAdapter } from "./framework";

const KEY = "CREDENTIALS_ENCRYPTION_KEY";
let previousKey: string | undefined;

afterEach(() => {
  if (previousKey === undefined) delete process.env[KEY];
  else process.env[KEY] = previousKey;
});

describe("integration marketplace", () => {
  it("lists all catalog providers with implemented adapters", () => {
    const providers = getMarketplaceProviders();
    expect(providers.length).toBe(13);
    for (const provider of providers) {
      expect(provider.isImplemented).toBe(true);
      expect(
        provider.statusLabel === "Awaiting configuration" ||
          provider.statusLabel === "Available"
      ).toBe(true);
      const adapter = getIntegrationAdapter(provider.id);
      expect(adapter).not.toBeNull();
      expect(adapter?.sync).toBeTypeOf("function");
      expect(adapter?.healthCheck).toBeTypeOf("function");
    }
  });

  it("does not claim runtime ready without encryption", () => {
    previousKey = process.env[KEY];
    delete process.env[KEY];
    const providers = getMarketplaceProviders();
    for (const provider of providers) {
      expect(provider.runtimeReady).toBe(false);
      expect(provider.statusLabel).toBe("Awaiting configuration");
    }
  });

  it("marks encryption-backed API-key providers ready when key is set", () => {
    previousKey = process.env[KEY];
    process.env[KEY] = "ascend-test-encryption-key-please-rotate-32+";
    const stripe = getMarketplaceProviders().find((p) => p.id === "stripe");
    expect(stripe?.runtimeReady).toBe(true);
    expect(stripe?.statusLabel).toBe("Available");
    expect(stripe?.apiKeyReady).toBe(true);
    expect(stripe?.oauthReady).toBe(false);
  });
});
