/**
 * Live Stripe TEST-mode validation.
 * Skips unless RUN_STRIPE_LIVE_TESTS=1 and STRIPE_SECRET_KEY_TEST is present.
 * Never prints secrets. Never writes to the database.
 */
import { describe, expect, it } from "vitest";
import { stripeAdapter } from "./stripe";

const run = process.env.RUN_STRIPE_LIVE_TESTS === "1";
const testKey = process.env.STRIPE_SECRET_KEY_TEST || "";

describe.runIf(run && Boolean(testKey))("stripe live test-mode adapter", () => {
  it("validates a real test secret key before connect", async () => {
    const creds = await stripeAdapter.validateApiKey!({ api_key: testKey });
    expect(creds.auth_mode).toBe("api_key");
    expect(typeof creds.api_key).toBe("string");
    expect(String(creds.api_key).startsWith("sk_test_")).toBe(true);
    expect(creds.livemode).toBe(false);
  });

  it("rejects invalid credentials", async () => {
    await expect(
      stripeAdapter.validateApiKey!({ api_key: "sk_test_this_key_is_invalid" })
    ).rejects.toThrow();
  });

  it("syncs real charge amounts without fabricating records", async () => {
    const result = await stripeAdapter.sync(
      { api_key: testKey, auth_mode: "api_key" },
      { organizationId: "live-test-org", connectionId: "live-test-conn" }
    );
    expect(result.ok).toBe(true);
    expect(result.healthStatus).toBe("healthy");
    for (const row of result.syncedRecords || []) {
      expect(row.externalId).toMatch(/^stripe_(charge|refund)_/);
      expect(row.amount).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(row.amount)).toBe(true);
      expect(row.currency).toMatch(/^[A-Z]{3}$/);
    }
  });

  it("health check succeeds for authenticated test key", async () => {
    const health = await stripeAdapter.healthCheck({
      api_key: testKey,
      auth_mode: "api_key",
    });
    expect(health.ok).toBe(true);
    expect(health.healthStatus).toBe("healthy");
  });
});
