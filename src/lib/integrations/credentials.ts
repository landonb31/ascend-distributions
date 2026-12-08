import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

const ALGO = "aes-256-gcm";
const MIN_KEY_LENGTH = 32;

function getKeyMaterial(): string | null {
  const raw = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!raw || raw.trim().length < MIN_KEY_LENGTH) return null;
  return raw.trim();
}

function getKey(): Buffer | null {
  const raw = getKeyMaterial();
  if (!raw) return null;
  return createHash("sha256").update(raw).digest();
}

export function isCredentialEncryptionConfigured() {
  return Boolean(getKey());
}

export type CredentialEncryptionStatus = {
  configured: boolean;
  algorithm: typeof ALGO;
  minKeyLength: number;
  issues: string[];
};

export function getCredentialEncryptionStatus(): CredentialEncryptionStatus {
  const issues: string[] = [];
  const raw = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!raw) issues.push("CREDENTIALS_ENCRYPTION_KEY is missing");
  else if (raw.trim().length < MIN_KEY_LENGTH) {
    issues.push(`CREDENTIALS_ENCRYPTION_KEY must be at least ${MIN_KEY_LENGTH} characters`);
  }
  return {
    configured: issues.length === 0,
    algorithm: ALGO,
    minKeyLength: MIN_KEY_LENGTH,
    issues,
  };
}

/**
 * Call when integration connect flows are enabled.
 * Throws if encryption is not safely configured — never allow plaintext storage.
 */
export function assertCredentialEncryptionReady() {
  const status = getCredentialEncryptionStatus();
  if (!status.configured) {
    throw new Error(
      `Integration credentials cannot be stored: ${status.issues.join("; ")}`
    );
  }
}

const INTEGRATION_ENV_HINTS = [
  "STRIPE_CONNECT_CLIENT_ID",
  "PAYPAL_CLIENT_ID",
  "PLAID_CLIENT_ID",
  "QUICKBOOKS_CLIENT_ID",
  "SHOPIFY_API_KEY",
  "GITHUB_CLIENT_ID",
  "OPENAI_API_KEY",
] as const;

/** True when operators explicitly enable integrations or any provider env is present. */
export function areIntegrationsEnabled() {
  if (process.env.ASCEND_INTEGRATIONS_ENABLED === "true") return true;
  return INTEGRATION_ENV_HINTS.some((key) => Boolean(process.env[key]));
}

/**
 * Startup gate: when integrations are enabled, CREDENTIALS_ENCRYPTION_KEY must be valid.
 * Never allow a boot path that could store plaintext provider credentials.
 */
export function validateIntegrationsEncryptionAtStartup() {
  if (!areIntegrationsEnabled()) return;
  assertCredentialEncryptionReady();
}

/** Encrypt JSON-serializable credential payloads for at-rest storage (AES-256-GCM). */
export function encryptCredentials(payload: Record<string, unknown>): string {
  assertCredentialEncryptionReady();
  const key = getKey();
  if (!key) throw new Error("CREDENTIALS_ENCRYPTION_KEY is not configured");

  const iv = randomBytes(12); // unique IV per encryption
  const cipher = createCipheriv(ALGO, key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag(); // authentication tag
  return `v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptCredentials(blob: string): Record<string, unknown> {
  assertCredentialEncryptionReady();
  const key = getKey();
  if (!key) throw new Error("CREDENTIALS_ENCRYPTION_KEY is not configured");

  const [version, ivB64, tagB64, dataB64] = blob.split(":");
  if (version !== "v1" || !ivB64 || !tagB64 || !dataB64) {
    throw new Error("Invalid credential payload");
  }
  const decipher = createDecipheriv(ALGO, key, Buffer.from(ivB64, "base64url"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString("utf8")) as Record<string, unknown>;
}

/**
 * Strip credential-looking tokens from provider error strings before returning
 * them to the browser (OpenAI/others sometimes echo partial keys).
 */
export function redactProviderErrorMessage(message: string): string {
  return message
    .replace(/\b(sk|rk|pk|ghp|gho|github_pat|shpat|xox[baprs]|sbp)[_-][A-Za-z0-9_\-]{8,}/gi, "[redacted]")
    .replace(/\b(sk-ant|sk-proj)[_-][A-Za-z0-9_\-]{8,}/gi, "[redacted]")
    .replace(/\b(Bearer\s+)[A-Za-z0-9._\-]{12,}/gi, "$1[redacted]")
    .slice(0, 300);
}

/** Rotate ciphertext from a previous key material to the current key. */
export function reencryptCredentials(
  blob: string,
  previousKeyMaterial: string
): string {
  if (!previousKeyMaterial || previousKeyMaterial.length < MIN_KEY_LENGTH) {
    throw new Error("Previous encryption key is invalid");
  }
  const prevKey = createHash("sha256").update(previousKeyMaterial).digest();
  const [version, ivB64, tagB64, dataB64] = blob.split(":");
  if (version !== "v1" || !ivB64 || !tagB64 || !dataB64) {
    throw new Error("Invalid credential payload");
  }
  const decipher = createDecipheriv(ALGO, prevKey, Buffer.from(ivB64, "base64url"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final(),
  ]);
  const payload = JSON.parse(decrypted.toString("utf8")) as Record<string, unknown>;
  return encryptCredentials(payload);
}
