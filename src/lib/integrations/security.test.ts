import { afterEach, describe, expect, it } from "vitest";
import {
  decryptCredentials,
  encryptCredentials,
  isCredentialEncryptionConfigured,
} from "./credentials";
import { getMarketplaceProviders } from "./framework";

const KEY = "CREDENTIALS_ENCRYPTION_KEY";
let previousKey: string | undefined;

afterEach(() => {
  if (previousKey === undefined) delete process.env[KEY];
  else process.env[KEY] = previousKey;
});

describe("integration security invariants", () => {
  it("never fabricates connected status from marketplace catalog", () => {
    previousKey = process.env[KEY];
    delete process.env[KEY];
    const providers = getMarketplaceProviders();
    for (const p of providers) {
      expect(p.runtimeReady).toBe(false);
      // Catalog must not imply an authenticated connection
      expect(p.statusLabel).not.toMatch(/connected/i);
    }
  });

  it("encrypts credentials without leaving plaintext material in ciphertext", () => {
    previousKey = process.env[KEY];
    process.env[KEY] = "ascend-test-encryption-key-please-rotate-32+";
    expect(isCredentialEncryptionConfigured()).toBe(true);
    const secret = "sk_test_super_secret_value_do_not_leak";
    const blob = encryptCredentials({ api_key: secret });
    expect(blob.includes(secret)).toBe(false);
    expect(blob.startsWith("v1:")).toBe(true);
    expect(decryptCredentials(blob).api_key).toBe(secret);
  });

  it("stripe authorize URL uses platform-compatible read_write scope", async () => {
    previousKey = process.env[KEY];
    process.env[KEY] = "ascend-test-encryption-key-please-rotate-32+";
    process.env.STRIPE_CONNECT_CLIENT_ID = "ca_test";
    const { stripeAdapter } = await import("./adapters/stripe");
    const url = stripeAdapter.getAuthorizeUrl!({
      organizationId: "org",
      redirectUri: "http://localhost:3000/api/integrations/oauth/callback",
      state: "abc",
    });
    expect(url).toContain("scope=read_write");
    expect(url).not.toContain("scope=read_only");
    delete process.env.STRIPE_CONNECT_CLIENT_ID;
  });
});
