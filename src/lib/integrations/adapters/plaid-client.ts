import {
  Configuration,
  PlaidApi,
  PlaidEnvironments,
  Products,
  CountryCode,
  type LinkTokenCreateRequest,
  type Transaction,
  type RemovedTransaction,
  type AccountBase,
} from "plaid/legacy";
import { getIntegrationAppUrl } from "../app-url";

function env(key: string) {
  return process.env[key]?.trim() || "";
}

export function isPlaidConfigured() {
  return Boolean(env("PLAID_CLIENT_ID") && env("PLAID_SECRET"));
}

export function plaidEnvName() {
  const name = (env("PLAID_ENV") || "sandbox").toLowerCase();
  return name === "production" ? "production" : "sandbox";
}

export function getPlaidClient() {
  const clientId = env("PLAID_CLIENT_ID");
  const secret = env("PLAID_SECRET");
  if (!clientId || !secret) {
    throw new Error("PLAID_CLIENT_ID and PLAID_SECRET are required");
  }
  const basePath =
    plaidEnvName() === "production"
      ? PlaidEnvironments.production
      : PlaidEnvironments.sandbox;

  return new PlaidApi(
    new Configuration({
      basePath,
      baseOptions: {
        headers: {
          "PLAID-CLIENT-ID": clientId,
          "PLAID-SECRET": secret,
        },
      },
    })
  );
}

export async function createPlaidLinkToken(input: {
  organizationId: string;
  userId: string;
  accessToken?: string;
}) {
  const client = getPlaidClient();
  const webhook = `${getIntegrationAppUrl()}/api/integrations/plaid/webhook`;
  const body: LinkTokenCreateRequest = {
    user: { client_user_id: `${input.organizationId}:${input.userId}` },
    client_name: "ASCEND",
    language: "en",
    country_codes: [CountryCode.Us],
    webhook,
  };

  if (input.accessToken) {
    // Update mode for reconnect / re-auth
    body.access_token = input.accessToken;
  } else {
    body.products = [Products.Transactions];
  }

  const res = await client.linkTokenCreate(body);
  return {
    link_token: res.data.link_token,
    expiration: res.data.expiration,
    request_id: res.data.request_id,
  };
}

export async function exchangePlaidPublicToken(publicToken: string) {
  const client = getPlaidClient();
  const exchanged = await client.itemPublicTokenExchange({ public_token: publicToken });
  const accessToken = exchanged.data.access_token;
  const itemId = exchanged.data.item_id;

  const item = await client.itemGet({ access_token: accessToken });
  const institutionId = item.data.item.institution_id || undefined;

  let institutionName: string | undefined;
  if (institutionId) {
    try {
      const inst = await client.institutionsGetById({
        institution_id: institutionId,
        country_codes: [CountryCode.Us],
      });
      institutionName = inst.data.institution.name;
    } catch {
      institutionName = undefined;
    }
  }

  const accountsRes = await client.accountsGet({ access_token: accessToken });
  const accounts = (accountsRes.data.accounts || []).map(mapAccount);

  return {
    access_token: accessToken,
    item_id: itemId,
    institution_id: institutionId,
    institution_name: institutionName,
    accounts,
    transactions_cursor: "",
    account_label: institutionName
      ? `Plaid · ${institutionName}`
      : institutionId
        ? `Plaid (${institutionId})`
        : "Plaid bank link",
  };
}

export function mapAccount(account: AccountBase) {
  return {
    account_id: account.account_id,
    name: account.name,
    official_name: account.official_name || null,
    type: account.type,
    subtype: account.subtype || null,
    mask: account.mask || null,
    balances: {
      available: account.balances.available ?? null,
      current: account.balances.current ?? null,
      iso_currency_code: account.balances.iso_currency_code || "USD",
      unofficial_currency_code: account.balances.unofficial_currency_code || null,
    },
  };
}

export type MappedPlaidTx = {
  transaction_id: string;
  account_id: string;
  amount: number;
  iso_currency_code: string;
  name: string;
  merchant_name: string | null;
  date: string;
  datetime: string | null;
  pending: boolean;
  pending_transaction_id: string | null;
  payment_channel: string | null;
  category: string[] | null;
  personal_finance_category: string | null;
  transaction_code: string | null;
  transfer_like: boolean;
};

function isTransferLike(tx: Transaction): boolean {
  const pfc = tx.personal_finance_category?.primary?.toUpperCase() || "";
  const cats = (tx.category || []).map((c) => c.toLowerCase());
  if (pfc.includes("TRANSFER")) return true;
  if (cats.some((c) => c.includes("transfer"))) return true;
  if (tx.transaction_code && /transfer/i.test(String(tx.transaction_code))) return true;
  return false;
}

export function mapTransaction(tx: Transaction): MappedPlaidTx {
  return {
    transaction_id: tx.transaction_id,
    account_id: tx.account_id,
    amount: tx.amount,
    iso_currency_code: tx.iso_currency_code || "USD",
    name: tx.name,
    merchant_name: tx.merchant_name || null,
    date: tx.date,
    datetime: tx.datetime || null,
    pending: Boolean(tx.pending),
    pending_transaction_id: tx.pending_transaction_id || null,
    payment_channel: tx.payment_channel || null,
    category: tx.category || null,
    personal_finance_category: tx.personal_finance_category?.primary || null,
    transaction_code: tx.transaction_code ? String(tx.transaction_code) : null,
    transfer_like: isTransferLike(tx),
  };
}

/** Incremental sync via /transactions/sync with pagination. */
export async function syncPlaidTransactions(input: {
  accessToken: string;
  cursor?: string;
  maxPages?: number;
}) {
  const client = getPlaidClient();
  let cursor = input.cursor || "";
  const maxPages = input.maxPages ?? 50;
  const added: MappedPlaidTx[] = [];
  const modified: MappedPlaidTx[] = [];
  const removed: RemovedTransaction[] = [];
  let pages = 0;
  let hasMore = true;

  while (hasMore && pages < maxPages) {
    pages += 1;
    const res = await client.transactionsSync({
      access_token: input.accessToken,
      cursor: cursor || undefined,
      count: 500,
    });
    for (const tx of res.data.added || []) added.push(mapTransaction(tx));
    for (const tx of res.data.modified || []) modified.push(mapTransaction(tx));
    for (const tx of res.data.removed || []) removed.push(tx);
    hasMore = Boolean(res.data.has_more);
    cursor = res.data.next_cursor || cursor;
  }

  const accountsRes = await client.accountsGet({ access_token: input.accessToken });
  const accounts = (accountsRes.data.accounts || []).map(mapAccount);

  return {
    accounts,
    added,
    modified,
    removed,
    cursor,
    pages,
    has_more: hasMore,
  };
}

export async function removePlaidItem(accessToken: string) {
  const client = getPlaidClient();
  await client.itemRemove({ access_token: accessToken });
}

export async function getPlaidItem(accessToken: string) {
  const client = getPlaidClient();
  return client.itemGet({ access_token: accessToken });
}

/** Sandbox-only helper for automated tests (bypasses Link UI). */
export async function createSandboxPublicToken(institutionId = "ins_109508") {
  if (plaidEnvName() !== "sandbox") {
    throw new Error("Sandbox public token create is only available in PLAID_ENV=sandbox");
  }
  const client = getPlaidClient();
  const res = await client.sandboxPublicTokenCreate({
    institution_id: institutionId,
    initial_products: [Products.Transactions],
  });
  return res.data.public_token;
}

export async function getWebhookVerificationKey(keyId: string) {
  const client = getPlaidClient();
  const res = await client.webhookVerificationKeyGet({ key_id: keyId });
  return res.data.key;
}
