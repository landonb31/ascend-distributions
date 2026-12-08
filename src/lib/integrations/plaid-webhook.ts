import { createHash, createPublicKey, createVerify, timingSafeEqual } from "crypto";
import { getWebhookVerificationKey } from "./adapters/plaid-client";

type PlaidJwk = {
  alg?: string;
  crv?: string;
  kid?: string;
  kty?: string;
  x?: string;
  y?: string;
};

function decodeJwtPart(part: string) {
  return Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

/**
 * Verify a Plaid webhook JWT (Plaid-Verification header) against the request body.
 * See https://plaid.com/docs/api/webhooks/webhook-verification/
 */
export async function verifyPlaidWebhook(input: {
  body: string;
  plaidVerificationHeader: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const header = input.plaidVerificationHeader?.trim();
  if (!header) return { ok: false, error: "Missing Plaid-Verification header" };

  const parts = header.split(".");
  if (parts.length !== 3) return { ok: false, error: "Malformed Plaid-Verification JWT" };

  try {
    const headerJson = JSON.parse(decodeJwtPart(parts[0]).toString("utf8")) as {
      alg?: string;
      kid?: string;
    };
    if (headerJson.alg !== "ES256" || !headerJson.kid) {
      return { ok: false, error: "Unsupported Plaid webhook JWT header" };
    }

    const key = (await getWebhookVerificationKey(headerJson.kid)) as PlaidJwk;
    const publicKey = createPublicKey({
      key: {
        kty: key.kty || "EC",
        crv: key.crv || "P-256",
        x: key.x,
        y: key.y,
      },
      format: "jwk",
    });

    const signed = `${parts[0]}.${parts[1]}`;
    const signature = decodeJwtPart(parts[2]);
    const verifier = createVerify("SHA256");
    verifier.update(signed);
    verifier.end();
    const valid = verifier.verify({ key: publicKey, dsaEncoding: "ieee-p1363" }, signature);
    if (!valid) return { ok: false, error: "Invalid Plaid webhook signature" };

    const claims = JSON.parse(decodeJwtPart(parts[1]).toString("utf8")) as {
      iat?: number;
      request_body_sha256?: string;
    };
    if (typeof claims.iat !== "number") {
      return { ok: false, error: "Missing iat claim" };
    }
    // Reject stale tokens (> 5 minutes)
    if (Math.abs(Date.now() / 1000 - claims.iat) > 300) {
      return { ok: false, error: "Plaid webhook JWT expired" };
    }

    const bodyHash = createHash("sha256").update(input.body, "utf8").digest("hex");
    const claimed = String(claims.request_body_sha256 || "");
    if (!claimed || claimed.length !== bodyHash.length) {
      return { ok: false, error: "Missing request_body_sha256 claim" };
    }
    const a = Buffer.from(bodyHash, "utf8");
    const b = Buffer.from(claimed, "utf8");
    if (!timingSafeEqual(a, b)) {
      return { ok: false, error: "Webhook body hash mismatch" };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Webhook verification failed",
    };
  }
}
