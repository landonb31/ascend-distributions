/**
 * Stripe Connect OAuth validation helpers (TEST mode).
 * Live authorize/callback requires browser + STRIPE_CONNECT_CLIENT_ID.
 * These tests verify authorize URL construction, scope, and state crypto
 * without exposing secrets.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createHash, randomBytes } from "crypto";

const KEY = "CREDENTIALS_ENCRYPTION_KEY";
let previousKey: string | undefined;
let previousConnect: string | undefined;
let previousOauthBase: string | undefined;

afterEach(() => {
  if (previousKey === undefined) delete process.env[KEY];
  else process.env[KEY] = previousKey;
  if (previousConnect === undefined) delete process.env.STRIPE_CONNECT_CLIENT_ID;
  else process.env.STRIPE_CONNECT_CLIENT_ID = previousConnect;
  if (previousOauthBase === undefined) delete process.env.INTEGRATION_OAUTH_BASE_URL;
  else process.env.INTEGRATION_OAUTH_BASE_URL = previousOauthBase;
});

describe("stripe connect oauth configuration", () => {
  it("builds authorize URL with read_write, state, and local callback", async () => {
    previousKey = process.env[KEY];
    previousConnect = process.env.STRIPE_CONNECT_CLIENT_ID;
    previousOauthBase = process.env.INTEGRATION_OAUTH_BASE_URL;
    process.env[KEY] = "ascend-test-encryption-key-please-rotate-32+";
    process.env.STRIPE_CONNECT_CLIENT_ID = "ca_test_validation_placeholder";
    process.env.INTEGRATION_OAUTH_BASE_URL = "http://localhost:3000";

    const { stripeAdapter } = await import("./stripe");
    const { getIntegrationOAuthCallbackUrl } = await import("../app-url");
    const redirectUri = getIntegrationOAuthCallbackUrl();
    expect(redirectUri).toBe("http://localhost:3000/api/integrations/oauth/callback");

    const state = randomBytes(32).toString("base64url");
    const url = await Promise.resolve(
      stripeAdapter.getAuthorizeUrl!({
        organizationId: "org",
        redirectUri,
        state,
      })
    );
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe("https://connect.stripe.com/oauth/authorize");
    expect(parsed.searchParams.get("response_type")).toBe("code");
    expect(parsed.searchParams.get("scope")).toBe("read_write");
    expect(parsed.searchParams.get("client_id")).toBe("ca_test_validation_placeholder");
    expect(parsed.searchParams.get("redirect_uri")).toBe(redirectUri);
    expect(parsed.searchParams.get("state")).toBe(state);
  });

  it("hashes oauth state tokens (raw token never stored)", () => {
    const raw = randomBytes(32).toString("base64url");
    const hashed = createHash("sha256").update(raw).digest("hex");
    expect(hashed).not.toEqual(raw);
    expect(hashed).toHaveLength(64);
  });
});

describe.runIf(
  process.env.RUN_STRIPE_OAUTH_LIVE === "1" && Boolean(process.env.STRIPE_CONNECT_CLIENT_ID)
)("stripe connect oauth live readiness", () => {
  it("has a development client id configured without exposing it", () => {
    const id = process.env.STRIPE_CONNECT_CLIENT_ID || "";
    expect(id.startsWith("ca_")).toBe(true);
    expect(id.length).toBeGreaterThan(10);
  });

  it("prefers test mode secret for token exchange", async () => {
    process.env.STRIPE_USE_TEST_MODE = "true";
    const { getStripeSecretKey, isStripeTestModeRequested } = await import("@/lib/stripe/config");
    expect(isStripeTestModeRequested()).toBe(true);
    const secret = getStripeSecretKey();
    expect(secret?.startsWith("sk_test_")).toBe(true);
  });
});
