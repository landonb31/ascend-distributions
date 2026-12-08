import { afterEach, describe, expect, it } from "vitest";
import {
  decryptCredentials,
  encryptCredentials,
  isCredentialEncryptionConfigured,
  redactProviderErrorMessage,
  validateIntegrationsEncryptionAtStartup,
} from "./credentials";

const KEY = "CREDENTIALS_ENCRYPTION_KEY";
const FLAG = "ASCEND_INTEGRATIONS_ENABLED";
let previousKey: string | undefined;
let previousFlag: string | undefined;

afterEach(() => {
  if (previousKey === undefined) delete process.env[KEY];
  else process.env[KEY] = previousKey;
  if (previousFlag === undefined) delete process.env[FLAG];
  else process.env[FLAG] = previousFlag;
});

describe("credential encryption", () => {
  it("reports when encryption key is missing", () => {
    previousKey = process.env[KEY];
    delete process.env[KEY];
    expect(isCredentialEncryptionConfigured()).toBe(false);
  });

  it("round-trips encrypted credentials with unique IVs", () => {
    previousKey = process.env[KEY];
    process.env[KEY] = "ascend-test-encryption-key-please-rotate-32+";
    expect(isCredentialEncryptionConfigured()).toBe(true);
    const blobA = encryptCredentials({ access_token: "tok_test", refresh_token: "ref" });
    const blobB = encryptCredentials({ access_token: "tok_test", refresh_token: "ref" });
    expect(blobA.startsWith("v1:")).toBe(true);
    expect(blobA).not.toEqual(blobB);
    expect(decryptCredentials(blobA)).toEqual({
      access_token: "tok_test",
      refresh_token: "ref",
    });
  });

  it("fails startup when integrations enabled without encryption key", () => {
    previousKey = process.env[KEY];
    previousFlag = process.env[FLAG];
    delete process.env[KEY];
    process.env[FLAG] = "true";
    expect(() => validateIntegrationsEncryptionAtStartup()).toThrow(
      /CREDENTIALS_ENCRYPTION_KEY/
    );
  });

  it("redacts credential-looking tokens from provider error messages", () => {
    const raw =
      "Incorrect API key provided: sk-invalid-ascend-validation-only. See docs.";
    const cleaned = redactProviderErrorMessage(raw);
    expect(cleaned).not.toMatch(/sk-invalid/);
    expect(cleaned).toContain("[redacted]");
  });
});
