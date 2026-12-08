/**
 * Next.js instrumentation runs for Node and Edge.
 * Do not import Node-only modules (e.g. crypto) here — keep a lightweight env gate.
 * Full AES-GCM validation still runs via assertCredentialEncryptionReady() on encrypt/decrypt.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const integrationsEnabled =
    process.env.ASCEND_INTEGRATIONS_ENABLED === "true" ||
    [
      "STRIPE_CONNECT_CLIENT_ID",
      "PAYPAL_CLIENT_ID",
      "PLAID_CLIENT_ID",
      "QUICKBOOKS_CLIENT_ID",
      "SHOPIFY_API_KEY",
      "GITHUB_CLIENT_ID",
      "OPENAI_API_KEY",
    ].some((key) => Boolean(process.env[key]));

  if (!integrationsEnabled) return;

  const raw = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!raw || raw.trim().length < 32) {
    const message =
      "Integration credentials cannot be stored: CREDENTIALS_ENCRYPTION_KEY is missing or shorter than 32 characters";
    console.error(`[ASCEND] ${message}`);
    throw new Error(message);
  }
}
