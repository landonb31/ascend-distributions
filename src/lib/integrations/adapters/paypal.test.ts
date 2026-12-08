import { afterEach, describe, expect, it, vi } from "vitest";
import { paypalAdapter } from "./paypal";

const KEY = "CREDENTIALS_ENCRYPTION_KEY";
let previousKey: string | undefined;

afterEach(() => {
  vi.unstubAllGlobals();
  if (previousKey === undefined) delete process.env[KEY];
  else process.env[KEY] = previousKey;
});

describe("paypal adapter", () => {
  it("is ready when encryption is configured", () => {
    previousKey = process.env[KEY];
    process.env[KEY] = "ascend-test-encryption-key-please-rotate-32+";
    expect(paypalAdapter.isImplemented).toBe(true);
    expect(paypalAdapter.isRuntimeReady()).toBe(true);
  });

  it("authenticates with client credentials before marking connected", async () => {
    previousKey = process.env[KEY];
    process.env[KEY] = "ascend-test-encryption-key-please-rotate-32+";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ access_token: "token_test", expires_in: 3600 }),
      })
    );
    const creds = await paypalAdapter.validateApiKey!({
      client_id: "client",
      client_secret: "secret",
    });
    expect(creds.access_token).toBe("token_test");
    expect(creds.client_id).toBe("client");
  });

  it("fails auth when PayPal rejects credentials", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error_description: "invalid_client" }),
      })
    );
    await expect(
      paypalAdapter.validateApiKey!({ client_id: "bad", client_secret: "bad" })
    ).rejects.toThrow(/invalid_client|authentication failed/i);
  });
});
