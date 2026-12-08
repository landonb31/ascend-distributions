import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const balanceRetrieve = vi.fn();
const chargesList = vi.fn();
const refundsList = vi.fn();
const accountsRetrieve = vi.fn();
const oauthToken = vi.fn();
const oauthDeauthorize = vi.fn();

vi.mock("stripe", () => {
  class MockStripe {
    balance = { retrieve: balanceRetrieve };
    charges = { list: chargesList };
    refunds = { list: refundsList };
    accounts = { retrieve: accountsRetrieve };
    oauth = { token: oauthToken, deauthorize: oauthDeauthorize };
  }
  return { default: MockStripe };
});

describe("stripe adapter", () => {
  const KEY = "CREDENTIALS_ENCRYPTION_KEY";
  let previousKey: string | undefined;
  let previousTestMode: string | undefined;
  let previousConnect: string | undefined;

  beforeEach(async () => {
    vi.resetModules();
    previousKey = process.env[KEY];
    previousTestMode = process.env.STRIPE_USE_TEST_MODE;
    previousConnect = process.env.STRIPE_CONNECT_CLIENT_ID;
    process.env[KEY] = "ascend-test-encryption-key-please-rotate-32+";
    process.env.STRIPE_USE_TEST_MODE = "true";
    process.env.STRIPE_CONNECT_CLIENT_ID = "ca_test_client";
    balanceRetrieve.mockReset();
    chargesList.mockReset();
    refundsList.mockReset();
    accountsRetrieve.mockReset();
    oauthToken.mockReset();
    oauthDeauthorize.mockReset();
  });

  afterEach(() => {
    if (previousKey === undefined) delete process.env[KEY];
    else process.env[KEY] = previousKey;
    if (previousTestMode === undefined) delete process.env.STRIPE_USE_TEST_MODE;
    else process.env.STRIPE_USE_TEST_MODE = previousTestMode;
    if (previousConnect === undefined) delete process.env.STRIPE_CONNECT_CLIENT_ID;
    else process.env.STRIPE_CONNECT_CLIENT_ID = previousConnect;
  });

  it("is implemented and ready when encryption is configured", async () => {
    const { stripeAdapter } = await import("./stripe");
    expect(stripeAdapter.isImplemented).toBe(true);
    expect(stripeAdapter.isRuntimeReady()).toBe(true);
    expect(stripeAdapter.authModes).toContain("api_key");
    expect(stripeAdapter.authModes).toContain("oauth2");
  });

  it("rejects live keys while test mode is requested", async () => {
    const { stripeAdapter } = await import("./stripe");
    await expect(
      stripeAdapter.validateApiKey!({ api_key: "sk_live_forbidden" })
    ).rejects.toThrow(/Live Stripe keys are blocked/);
  });

  it("builds Connect authorize URL", async () => {
    const { stripeAdapter } = await import("./stripe");
    const url = stripeAdapter.getAuthorizeUrl!({
      organizationId: "org",
      redirectUri: "http://localhost:3000/api/integrations/oauth/callback",
      state: "state123",
    });
    expect(url).toContain("connect.stripe.com/oauth/authorize");
    expect(url).toContain("client_id=ca_test_client");
    expect(url).toContain("scope=read_write");
  });

  it("validates API keys against Stripe balance before connecting", async () => {
    balanceRetrieve.mockResolvedValue({ available: [], livemode: false });
    accountsRetrieve.mockResolvedValue({
      id: "acct_1",
      email: "seller@example.com",
      settings: { dashboard: { display_name: "Demo Store" } },
    });
    const { stripeAdapter } = await import("./stripe");
    const creds = await stripeAdapter.validateApiKey!({ api_key: "sk_test_123" });
    expect(creds.api_key).toBe("sk_test_123");
    expect(creds.account_label).toBe("Demo Store");
    expect(balanceRetrieve).toHaveBeenCalled();
  });

  it("syncs charges and refunds without fabricating amounts", async () => {
    balanceRetrieve.mockResolvedValue({
      available: [{ amount: 5000, currency: "usd" }],
      livemode: false,
    });
    chargesList.mockResolvedValue({
      data: [
        {
          id: "ch_1",
          paid: true,
          status: "succeeded",
          amount: 2500,
          currency: "usd",
          description: "Test charge",
          created: 1_700_000_000,
          customer: "cus_1",
          refunded: false,
        },
      ],
    });
    refundsList.mockResolvedValue({
      data: [
        {
          id: "re_1",
          status: "succeeded",
          amount: 500,
          currency: "usd",
          created: 1_700_000_100,
          charge: "ch_1",
        },
      ],
    });
    accountsRetrieve.mockResolvedValue({
      id: "acct_1",
      email: "seller@example.com",
      settings: { dashboard: { display_name: "Demo Store" } },
    });

    const { stripeAdapter } = await import("./stripe");
    const result = await stripeAdapter.sync(
      { api_key: "sk_test_123", auth_mode: "api_key" },
      { organizationId: "org", connectionId: "conn" }
    );

    expect(result.ok).toBe(true);
    expect(result.syncedRecords).toHaveLength(2);
    expect(result.syncedRecords?.[0]).toMatchObject({
      externalId: "stripe_charge_ch_1",
      type: "income",
      amount: 25,
      currency: "USD",
    });
    expect(result.syncedRecords?.[1]).toMatchObject({
      externalId: "stripe_refund_re_1",
      type: "expense",
      amount: 5,
    });
    expect(result.balances?.[0]).toEqual({
      amount: 50,
      currency: "USD",
      name: "available",
    });
  });

  it("health check fails closed on Stripe errors", async () => {
    balanceRetrieve.mockRejectedValue(new Error("invalid key"));
    const { stripeAdapter } = await import("./stripe");
    const health = await stripeAdapter.healthCheck({
      api_key: "sk_test_bad",
      auth_mode: "api_key",
    });
    expect(health.ok).toBe(false);
    expect(health.healthStatus).toBe("error");
  });
});
