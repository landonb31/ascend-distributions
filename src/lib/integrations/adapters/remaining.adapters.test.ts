import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountSubtype, AccountType } from "plaid/legacy";
import { plaidAdapter } from "./plaid";
import { quickbooksAdapter } from "./quickbooks";
import { shopifyAdapter } from "./shopify";
import { woocommerceAdapter } from "./woocommerce";
import { githubAdapter } from "./github";
import { vercelAdapter } from "./vercel";
import { supabaseAdapter } from "./supabase";
import { openaiAdapter } from "./openai";
import { anthropicAdapter } from "./anthropic";
import { googleWorkspaceAdapter } from "./google-workspace";
import { notionAdapter } from "./notion";

const KEY = "CREDENTIALS_ENCRYPTION_KEY";
const TEST_KEY = "ascend-test-encryption-key-please-rotate-32+";
let previous: Record<string, string | undefined> = {};

function setEnv(vars: Record<string, string | undefined>) {
  previous = {};
  for (const [k, v] of Object.entries(vars)) {
    previous[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

function restoreEnv() {
  for (const [k, v] of Object.entries(previous)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  previous = {};
}

afterEach(() => {
  vi.unstubAllGlobals();
  restoreEnv();
});

describe("remaining adapters — runtime gates", () => {
  it("encryption-only providers are ready when CREDENTIALS_ENCRYPTION_KEY is set", () => {
    setEnv({ [KEY]: TEST_KEY });
    for (const adapter of [
      shopifyAdapter,
      woocommerceAdapter,
      githubAdapter,
      vercelAdapter,
      supabaseAdapter,
      openaiAdapter,
      anthropicAdapter,
      notionAdapter,
    ]) {
      expect(adapter.isImplemented).toBe(true);
      expect(adapter.isRuntimeReady()).toBe(true);
    }
  });

  it("Plaid / QuickBooks / Google require platform OAuth or API secrets", () => {
    setEnv({
      [KEY]: TEST_KEY,
      PLAID_CLIENT_ID: undefined,
      PLAID_SECRET: undefined,
      QUICKBOOKS_CLIENT_ID: undefined,
      QUICKBOOKS_CLIENT_SECRET: undefined,
      GOOGLE_CLIENT_ID: undefined,
      GOOGLE_CLIENT_SECRET: undefined,
    });
    expect(plaidAdapter.isRuntimeReady()).toBe(false);
    expect(quickbooksAdapter.isRuntimeReady()).toBe(false);
    expect(googleWorkspaceAdapter.isRuntimeReady()).toBe(false);

    setEnv({
      [KEY]: TEST_KEY,
      PLAID_CLIENT_ID: "plaid_id",
      PLAID_SECRET: "plaid_secret",
      QUICKBOOKS_CLIENT_ID: "qb_id",
      QUICKBOOKS_CLIENT_SECRET: "qb_secret",
      GOOGLE_CLIENT_ID: "google_id",
      GOOGLE_CLIENT_SECRET: "google_secret",
    });
    expect(plaidAdapter.isRuntimeReady()).toBe(true);
    expect(quickbooksAdapter.isRuntimeReady()).toBe(true);
    expect(googleWorkspaceAdapter.isRuntimeReady()).toBe(true);
  });
});

describe("remaining adapters — invalid credential rejection", () => {
  it("OpenAI rejects bad keys", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: { message: "Incorrect API key provided" } }),
      })
    );
    await expect(openaiAdapter.validateApiKey!({ api_key: "sk-bad" })).rejects.toThrow(
      /Incorrect API key|authentication failed/i
    );
  });

  it("Anthropic rejects 401/403 keys", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { message: "invalid x-api-key" } }),
      })
    );
    await expect(anthropicAdapter.validateApiKey!({ api_key: "sk-ant-bad" })).rejects.toThrow(
      /authentication failed/i
    );
  });

  it("GitHub rejects bad tokens", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ message: "Bad credentials" }),
      })
    );
    await expect(githubAdapter.validateApiKey!({ api_key: "ghp_bad" })).rejects.toThrow();
  });

  it("Vercel rejects bad tokens", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: { message: "Not authorized" } }),
      })
    );
    await expect(vercelAdapter.validateApiKey!({ api_key: "bad" })).rejects.toThrow();
  });

  it("Notion rejects bad secrets", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ message: "API token is invalid" }),
      })
    );
    await expect(notionAdapter.validateApiKey!({ api_key: "secret_bad" })).rejects.toThrow();
  });

  it("WooCommerce rejects unauthorized stores", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ message: "Invalid signature" }),
      })
    );
    await expect(
      woocommerceAdapter.validateApiKey!({
        store_url: "https://example.com",
        consumer_key: "ck_bad",
        consumer_secret: "cs_bad",
      })
    ).rejects.toThrow();
  });

  it("Shopify rejects bad admin tokens", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ errors: "Invalid API key" }),
      })
    );
    await expect(
      shopifyAdapter.validateApiKey!({
        shop: "demo.myshopify.com",
        access_token: "shpat_bad",
      })
    ).rejects.toThrow();
  });

  it("Plaid rejects when platform secrets missing", async () => {
    setEnv({ [KEY]: TEST_KEY, PLAID_CLIENT_ID: undefined, PLAID_SECRET: undefined });
    await expect(
      plaidAdapter.validateApiKey!({ access_token: "access-sandbox-x" })
    ).rejects.toThrow(/PLAID_CLIENT_ID/);
  });

  it("Supabase rejects 401 project keys", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ status: 401, ok: false, json: async () => ({}) })
    );
    await expect(
      supabaseAdapter.validateApiKey!({
        project_url: "https://abc.supabase.co",
        supabase_key: "bad",
      })
    ).rejects.toThrow(/authentication failed/i);
  });
});

describe("remaining adapters — successful validate + sync (mocked)", () => {
  it("OpenAI validate + sync returns model usage without fabricating spend", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/models")) {
        return {
          ok: true,
          json: async () => ({ data: [{ id: "gpt-4o", owned_by: "openai" }] }),
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const creds = await openaiAdapter.validateApiKey!({ api_key: "sk-test" });
    expect(creds.api_key).toBe("sk-test");
    const sync = await openaiAdapter.sync!(creds, { organizationId: "org", connectionId: "conn" });
    expect(sync.ok).toBe(true);
    expect(sync.healthStatus).toBe("healthy");
    expect(sync.syncedRecords || []).toHaveLength(0);
    expect((sync.usage as { costs_available?: boolean })?.costs_available).toBe(false);
  });

  it("Anthropic validate lists models only (no billing probe)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ data: [{ id: "claude-3-5-sonnet" }] }),
      })
    );
    const creds = await anthropicAdapter.validateApiKey!({ api_key: "sk-ant-test" });
    expect(creds.api_key).toBe("sk-ant-test");
    const sync = await anthropicAdapter.sync!(creds, { organizationId: "org", connectionId: "conn" });
    expect(sync.ok).toBe(true);
    expect(sync.syncedRecords || []).toHaveLength(0);
  });

  it("GitHub sync is metadata-only (zero financial records)", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/user") && !String(url).includes("/user/repos")) {
        return { ok: true, json: async () => ({ login: "ascend", id: 1 }) };
      }
      const page = Number(new URL(String(url)).searchParams.get("page") || "1");
      if (page > 1) return { ok: true, json: async () => [] };
      return {
        ok: true,
        json: async () => [
          {
            id: 1,
            name: "repo",
            full_name: "ascend/repo",
            private: false,
            updated_at: "2026-12-01T00:00:00Z",
            language: "TypeScript",
            default_branch: "main",
          },
        ],
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const creds = await githubAdapter.validateApiKey!({ api_key: "ghp_test" });
    const sync = await githubAdapter.sync!(creds, { organizationId: "org", connectionId: "conn" });
    expect(sync.ok).toBe(true);
    expect(sync.records).toBe(0);
    expect(sync.syncedRecords || []).toHaveLength(0);
    expect((sync.usage as { repository_count?: number })?.repository_count).toBe(1);
  });

  it("Vercel sync is metadata-only", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/v2/user")) {
        return { ok: true, json: async () => ({ user: { username: "ascend", id: "1" } }) };
      }
      if (u.includes("/v9/projects")) {
        return { ok: true, json: async () => ({ projects: [{ id: "p1", name: "app" }] }) };
      }
      return { ok: true, json: async () => ({ deployments: [] }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const creds = await vercelAdapter.validateApiKey!({ api_key: "vercel_test" });
    const sync = await vercelAdapter.sync!(creds, { organizationId: "org", connectionId: "conn" });
    expect(sync.ok).toBe(true);
    expect(sync.records).toBe(0);
  });

  it("Notion sync is search metadata only", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes("/users/me")) {
        return { ok: true, json: async () => ({ name: "Bot", id: "u1", type: "bot" }) };
      }
      expect(init?.method || "GET").toMatch(/POST|GET/i);
      return { ok: true, json: async () => ({ results: [{ id: "p1", object: "page" }] }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const creds = await notionAdapter.validateApiKey!({ api_key: "secret_test" });
    const sync = await notionAdapter.sync!(creds, { organizationId: "org", connectionId: "conn" });
    expect(sync.ok).toBe(true);
    expect(sync.records).toBe(0);
  });

  it("WooCommerce sync maps order totals without fabricating amounts", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("system_status")) {
        return { ok: true, json: async () => ({ environment: { version: "8.0" } }), headers: new Headers() };
      }
      const page = Number(new URL(String(url)).searchParams.get("page") || "1");
      if (page > 1) {
        return { ok: true, json: async () => [], headers: new Headers({ "x-wp-totalpages": "1" }) };
      }
      return {
        ok: true,
        json: async () => [
          {
            id: 10,
            total: "25.50",
            currency: "USD",
            status: "completed",
            date_created_gmt: "2026-12-01T00:00:00",
          },
        ],
        headers: new Headers({ "x-wp-totalpages": "1" }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const creds = await woocommerceAdapter.validateApiKey!({
      store_url: "https://shop.example",
      consumer_key: "ck",
      consumer_secret: "cs",
    });
    const sync = await woocommerceAdapter.sync!(creds, { organizationId: "org", connectionId: "conn" });
    expect(sync.ok).toBe(true);
    expect(sync.syncedRecords?.[0]?.amount).toBe(25.5);
    expect(sync.syncedRecords?.[0]?.externalId).toContain("10");
  });

  it("Shopify sync maps order totals from Admin API", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/shop.json")) {
        return {
          ok: true,
          json: async () => ({ shop: { name: "Demo", domain: "demo.myshopify.com" } }),
          headers: new Headers(),
        };
      }
      return {
        ok: true,
        json: async () => ({
          orders: [
            {
              id: 99,
              total_price: "40.00",
              currency: "USD",
              financial_status: "paid",
              created_at: "2026-12-01T00:00:00Z",
              name: "#1001",
            },
          ],
        }),
        headers: new Headers(),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const creds = await shopifyAdapter.validateApiKey!({
      shop: "demo.myshopify.com",
      access_token: "shpat_test",
    });
    const sync = await shopifyAdapter.sync!(creds, { organizationId: "org", connectionId: "conn" });
    expect(sync.ok).toBe(true);
    expect(sync.syncedRecords?.[0]?.amount).toBe(40);
  });

  it("Plaid sync maps transaction amounts when platform secrets present", async () => {
    setEnv({ [KEY]: TEST_KEY, PLAID_CLIENT_ID: "id", PLAID_SECRET: "secret", PLAID_ENV: "sandbox" });
    const client = await import("./plaid-client");
    vi.spyOn(client, "syncPlaidTransactions").mockResolvedValue({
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
            current: 100,
            iso_currency_code: "USD",
            unofficial_currency_code: null,
          },
        },
      ],
      added: [
        {
          transaction_id: "tx1",
          account_id: "acc1",
          amount: 12.34,
          iso_currency_code: "USD",
          name: "Coffee",
          merchant_name: null,
          date: "2026-12-01",
          datetime: null,
          pending: false,
          pending_transaction_id: null,
          payment_channel: null,
          category: null,
          personal_finance_category: null,
          transaction_code: null,
          transfer_like: false,
        },
      ],
      modified: [],
      removed: [],
      cursor: "c1",
      pages: 1,
      has_more: false,
    });
    const sync = await plaidAdapter.sync!(
      { access_token: "access-sandbox-1" },
      { organizationId: "org", connectionId: "conn" }
    );
    expect(sync.ok).toBe(true);
    expect(sync.syncedRecords?.[0]?.amount).toBe(12.34);
  });

  it("Supabase project-key validate accepts non-401 responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ status: 200, ok: true, json: async () => ({}) })
    );
    const creds = await supabaseAdapter.validateApiKey!({
      project_url: "https://abc.supabase.co",
      supabase_key: "eyJanon",
    });
    expect(creds.project_url).toBe("https://abc.supabase.co");
    const sync = await supabaseAdapter.sync!(creds, { organizationId: "org", connectionId: "conn" });
    expect(sync.ok).toBe(true);
    expect(sync.records).toBe(0);
  });

  it("QuickBooks authorize URL requires configured client id", async () => {
    setEnv({
      [KEY]: TEST_KEY,
      QUICKBOOKS_CLIENT_ID: "qb_client",
      QUICKBOOKS_CLIENT_SECRET: "qb_secret",
    });
    const url = await quickbooksAdapter.getAuthorizeUrl!({
      organizationId: "org",
      redirectUri: "http://localhost:3000/api/integrations/oauth/callback",
      state: "state123",
      metadata: {},
    });
    expect(url).toContain("appcenter.intuit.com/connect/oauth2");
    expect(url).toContain("client_id=qb_client");
    expect(url).toContain("state=state123");
  });

  it("Google Workspace authorize URL uses Drive metadata scope", async () => {
    setEnv({
      [KEY]: TEST_KEY,
      GOOGLE_CLIENT_ID: "google_client",
      GOOGLE_CLIENT_SECRET: "google_secret",
    });
    const url = await googleWorkspaceAdapter.getAuthorizeUrl!({
      organizationId: "org",
      redirectUri: "http://localhost:3000/api/integrations/oauth/callback",
      state: "state456",
      metadata: {},
    });
    expect(url).toContain("accounts.google.com");
    expect(url).toContain("client_id=google_client");
    expect(decodeURIComponent(url)).toMatch(/drive\.metadata\.readonly|googleapis/);
  });
});
