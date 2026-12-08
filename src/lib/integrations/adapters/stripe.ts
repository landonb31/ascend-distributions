import Stripe from "stripe";
import { getStripeSecretKey, isStripeTestModeRequested } from "@/lib/stripe/config";
import { isCredentialEncryptionConfigured } from "../credentials";
import type { IntegrationAdapter, SyncRecord } from "../types";

function env(key: string) {
  return process.env[key]?.trim() || "";
}

function connectClientId() {
  return env("STRIPE_CONNECT_CLIENT_ID");
}

function platformSecret() {
  return getStripeSecretKey();
}

function assertTestKeyIfRequired(key: string) {
  if (isStripeTestModeRequested() && key.startsWith("sk_live_")) {
    throw new Error("Live Stripe keys are blocked while STRIPE_USE_TEST_MODE=true");
  }
  if (isStripeTestModeRequested() && key.startsWith("rk_live_")) {
    throw new Error("Live Stripe restricted keys are blocked while STRIPE_USE_TEST_MODE=true");
  }
}

function stripeClient(apiKey: string) {
  return new Stripe(apiKey, { typescript: true });
}

function resolveClient(credentials: Record<string, unknown>) {
  if (typeof credentials.api_key === "string" && credentials.api_key) {
    assertTestKeyIfRequired(credentials.api_key);
    return {
      client: stripeClient(credentials.api_key),
      // stripe-node rejects empty RequestOptions objects — omit when unused
      opts: undefined as Stripe.RequestOptions | undefined,
    };
  }
  const platform = platformSecret();
  if (!platform) throw new Error("Platform Stripe secret key is not configured");
  const accountId =
    typeof credentials.stripe_user_id === "string" ? credentials.stripe_user_id : undefined;
  if (!accountId) throw new Error("Stripe connected account id missing");
  return {
    client: stripeClient(platform),
    opts: { stripeAccount: accountId } as Stripe.RequestOptions,
  };
}

function centsToAmount(cents: number) {
  return Math.round(cents) / 100;
}

async function fetchStripeSync(credentials: Record<string, unknown>) {
  const { client, opts } = resolveClient(credentials);
  const [balance, charges, refunds, account] = await Promise.all([
    client.balance.retrieve(opts),
    client.charges.list({ limit: 100 }, opts),
    client.refunds.list({ limit: 50 }, opts),
    opts?.stripeAccount
      ? client.accounts.retrieve(opts.stripeAccount).catch(() => null)
      : client.accounts.retrieve().catch(() => null),
  ]);

  const syncedRecords: SyncRecord[] = [];

  for (const charge of charges.data) {
    if (!charge.paid || charge.status !== "succeeded") continue;
    syncedRecords.push({
      externalId: `stripe_charge_${charge.id}`,
      type: "income",
      amount: centsToAmount(charge.amount),
      currency: charge.currency.toUpperCase(),
      category: "stripe_payment",
      description: charge.description || `Stripe charge ${charge.id}`,
      occurredAt: new Date(charge.created * 1000).toISOString(),
      metadata: {
        provider: "stripe",
        charge_id: charge.id,
        customer: charge.customer,
        refunded: charge.refunded,
      },
    });
  }

  for (const refund of refunds.data) {
    if (refund.status !== "succeeded") continue;
    syncedRecords.push({
      externalId: `stripe_refund_${refund.id}`,
      type: "expense",
      amount: centsToAmount(refund.amount),
      currency: refund.currency.toUpperCase(),
      category: "stripe_refund",
      description: `Stripe refund ${refund.id}`,
      occurredAt: new Date(refund.created * 1000).toISOString(),
      metadata: {
        provider: "stripe",
        refund_id: refund.id,
        charge_id: refund.charge,
      },
    });
  }

  const accountLabel =
    (account && "settings" in account
      ? account.settings?.dashboard?.display_name ||
        ("email" in account ? (account.email as string | null) : null) ||
        account.id
      : null) ||
    (typeof credentials.stripe_user_id === "string" ? credentials.stripe_user_id : "Stripe account");

  const balances = balance.available.map((b) => ({
    amount: centsToAmount(b.amount),
    currency: b.currency.toUpperCase(),
    name: "available",
  }));

  return {
    syncedRecords,
    accountLabel: String(accountLabel),
    balances,
  };
}

export const stripeAdapter: IntegrationAdapter = {
  providerId: "stripe",
  authModes: ["oauth2", "api_key"],
  preferredAuthMode: connectClientId() ? "oauth2" : "api_key",
  isImplemented: true,
  isRuntimeReady: () => {
    if (!isCredentialEncryptionConfigured()) return false;
    // API-key mode needs only encryption; OAuth also needs Connect + platform secret
    return true;
  },
  getConfigInstructions: () => {
    const missing: string[] = [];
    if (!isCredentialEncryptionConfigured()) missing.push("CREDENTIALS_ENCRYPTION_KEY");
    if (!connectClientId()) {
      missing.push("STRIPE_CONNECT_CLIENT_ID (optional — enables Stripe Connect OAuth)");
    }
    if (!platformSecret()) {
      missing.push(
        isStripeTestModeRequested() ? "STRIPE_SECRET_KEY_TEST" : "STRIPE_SECRET_KEY"
      );
    }
    if (missing.length === 0) {
      return "Stripe is ready. Connect via Stripe Connect OAuth or paste a restricted/test secret key. ASCEND never marks Connected until authentication succeeds.";
    }
    return `Configure: ${missing.join(", ")}. API-key connect works once CREDENTIALS_ENCRYPTION_KEY is set.`;
  },
  getAuthorizeUrl: ({ redirectUri, state }) => {
    const clientId = connectClientId();
    if (!clientId) throw new Error("STRIPE_CONNECT_CLIENT_ID is not configured");
    const url = new URL("https://connect.stripe.com/oauth/authorize");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", clientId);
    // Platforms must request read_write; read_only is limited to legacy Connect extensions.
    // See https://docs.stripe.com/connect/oauth-reference
    url.searchParams.set("scope", "read_write");
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("state", state);
    return url.toString();
  },
  exchangeCode: async ({ code, redirectUri }) => {
    const secret = platformSecret();
    if (!secret) throw new Error("Platform Stripe secret key is not configured");
    const stripe = stripeClient(secret);
    const response = await stripe.oauth.token({
      grant_type: "authorization_code",
      code,
    });
    if (!response.stripe_user_id) {
      throw new Error("Stripe OAuth did not return a connected account id");
    }
    // Verify the connected account is reachable before marking connected
    await stripe.accounts.retrieve(response.stripe_user_id);
    return {
      auth_mode: "oauth2",
      stripe_user_id: response.stripe_user_id,
      access_token: response.access_token,
      refresh_token: response.refresh_token,
      token_type: response.token_type,
      scope: response.scope,
      redirect_uri: redirectUri,
      livemode: response.livemode === true,
    };
  },
  validateApiKey: async (input) => {
    const apiKey = (input.api_key || input.apiKey || "").trim();
    if (!apiKey) throw new Error("Stripe API key is required");
    if (!apiKey.startsWith("sk_") && !apiKey.startsWith("rk_")) {
      throw new Error("Stripe key must be a secret or restricted key");
    }
    assertTestKeyIfRequired(apiKey);
    const client = stripeClient(apiKey);
    const balance = await client.balance.retrieve();
    let accountLabel = "Stripe (API key)";
    try {
      const account = await client.accounts.retrieve();
      accountLabel =
        account.settings?.dashboard?.display_name || account.email || account.id || accountLabel;
    } catch {
      // Restricted keys may not allow accounts.retrieve — balance success is enough
      accountLabel = `Stripe (${balance.livemode ? "live" : "test"} key)`;
    }
    return {
      auth_mode: "api_key",
      api_key: apiKey,
      account_label: accountLabel,
      livemode: balance.livemode === true,
    };
  },
  refreshToken: async (credentials) => {
    if (credentials.auth_mode === "api_key") return credentials;
    const secret = platformSecret();
    const refresh = credentials.refresh_token;
    if (!secret || typeof refresh !== "string") return credentials;
    const stripe = stripeClient(secret);
    const response = await stripe.oauth.token({
      grant_type: "refresh_token",
      refresh_token: refresh,
    });
    return {
      ...credentials,
      access_token: response.access_token,
      refresh_token: response.refresh_token || refresh,
      stripe_user_id: response.stripe_user_id || credentials.stripe_user_id,
    };
  },
  sync: async (credentials) => {
    try {
      const data = await fetchStripeSync(credentials);
      return {
        ok: true,
        records: data.syncedRecords.length,
        syncedRecords: data.syncedRecords,
        accountLabel: data.accountLabel,
        balances: data.balances,
        healthStatus: "healthy" as const,
      };
    } catch (error) {
      return {
        ok: false,
        records: 0,
        error: error instanceof Error ? error.message : "Stripe sync failed",
        healthStatus: "error" as const,
      };
    }
  },
  healthCheck: async (credentials) => {
    try {
      const { client, opts } = resolveClient(credentials);
      await client.balance.retrieve(opts);
      return {
        ok: true,
        healthStatus: "healthy",
        accountLabel:
          typeof credentials.account_label === "string"
            ? credentials.account_label
            : typeof credentials.stripe_user_id === "string"
              ? credentials.stripe_user_id
              : "Stripe",
      };
    } catch (error) {
      return {
        ok: false,
        healthStatus: "error",
        message: error instanceof Error ? error.message : "Stripe health check failed",
      };
    }
  },
  revoke: async (credentials) => {
    if (credentials.auth_mode === "api_key") return;
    const secret = platformSecret();
    const accountId = credentials.stripe_user_id;
    const clientId = connectClientId();
    if (!secret || typeof accountId !== "string" || !clientId) return;
    const stripe = stripeClient(secret);
    await stripe.oauth.deauthorize({
      client_id: clientId,
      stripe_user_id: accountId,
    });
  },
};
