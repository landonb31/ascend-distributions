import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountSubtype, AccountType } from "plaid/legacy";

const KEY = "CREDENTIALS_ENCRYPTION_KEY";
let previous: Record<string, string | undefined> = {};

function setEnv(vars: Record<string, string | undefined>) {
  previous = {};
  for (const [k, v] of Object.entries(vars)) {
    previous[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const [k, v] of Object.entries(previous)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  previous = {};
});

describe("plaid adapter", () => {
  it("is not ready without platform secrets", async () => {
    setEnv({
      [KEY]: "ascend-test-encryption-key-please-rotate-32+",
      PLAID_CLIENT_ID: undefined,
      PLAID_SECRET: undefined,
    });
    const { plaidAdapter } = await import("./plaid");
    expect(plaidAdapter.isRuntimeReady()).toBe(false);
  });

  it("is ready in sandbox when client id + secret + encryption are set", async () => {
    setEnv({
      [KEY]: "ascend-test-encryption-key-please-rotate-32+",
      PLAID_CLIENT_ID: "client",
      PLAID_SECRET: "secret",
      PLAID_ENV: "sandbox",
    });
    const { plaidAdapter } = await import("./plaid");
    expect(plaidAdapter.isRuntimeReady()).toBe(true);
  });

  it("maps sync transactions with pending + transfer metadata and cursor update", async () => {
    setEnv({
      [KEY]: "ascend-test-encryption-key-please-rotate-32+",
      PLAID_CLIENT_ID: "client",
      PLAID_SECRET: "secret",
      PLAID_ENV: "sandbox",
    });

    const syncMod = await import("./plaid-client");
    vi.spyOn(syncMod, "syncPlaidTransactions").mockResolvedValue({
      accounts: [
        {
          account_id: "acc1",
          name: "Checking",
          official_name: null,
          type: AccountType.Depository,
          subtype: AccountSubtype.Checking,
          mask: "0000",
          balances: {
            available: 100,
            current: 110,
            iso_currency_code: "USD",
            unofficial_currency_code: null,
          },
        },
      ],
      added: [
        {
          transaction_id: "tx1",
          account_id: "acc1",
          amount: 12.5,
          iso_currency_code: "USD",
          name: "Coffee Shop",
          merchant_name: "Coffee",
          date: "2026-12-01",
          datetime: null,
          pending: false,
          pending_transaction_id: "pending1",
          payment_channel: "in store",
          category: ["Food"],
          personal_finance_category: "FOOD_AND_DRINK",
          transaction_code: null,
          transfer_like: false,
        },
        {
          transaction_id: "tx2",
          account_id: "acc1",
          amount: 50,
          iso_currency_code: "USD",
          name: "Transfer",
          merchant_name: null,
          date: "2026-12-02",
          datetime: null,
          pending: true,
          pending_transaction_id: null,
          payment_channel: "other",
          category: ["Transfer"],
          personal_finance_category: "TRANSFER_OUT",
          transaction_code: null,
          transfer_like: true,
        },
      ],
      modified: [],
      removed: [{ transaction_id: "old1", account_id: "acc1" }],
      cursor: "cursor-2",
      pages: 1,
      has_more: false,
    });

    const { plaidAdapter } = await import("./plaid");
    const result = await plaidAdapter.sync(
      { access_token: "access-sandbox", account_label: "Plaid · First Platypus Bank" },
      { organizationId: "org", connectionId: "conn" }
    );

    expect(result.ok).toBe(true);
    expect(result.healthStatus).toBe("healthy");
    expect(result.updatedCredentials?.transactions_cursor).toBe("cursor-2");
    expect(result.balances?.[0]?.amount).toBe(110);
    const coffee = result.syncedRecords?.find((r) => r.externalId === "plaid_tx1");
    expect(coffee?.amount).toBe(12.5);
    expect(coffee?.description).toBe("Coffee");
    expect(coffee?.metadata?.pending).toBe(false);
    const transfer = result.syncedRecords?.find((r) => r.externalId === "plaid_tx2");
    expect(transfer?.metadata?.pending).toBe(true);
    expect(transfer?.metadata?.transfer_like).toBe(true);
    const removed = result.syncedRecords?.find((r) => r.externalId === "plaid_old1");
    expect(removed?.metadata?.removed).toBe(true);
  });
});
