import { createHmac, timingSafeEqual } from "crypto";

/**
 * Shopify OAuth / install callback HMAC verification.
 * @see https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/authorization-code-grant
 */
export function normalizeShopifyShop(shop: string) {
  const cleaned = shop.replace(/^https?:\/\//, "").replace(/\/$/, "").toLowerCase();
  if (cleaned.includes(".")) return cleaned;
  return `${cleaned}.myshopify.com`;
}

export function isValidShopifyShopDomain(shop: string) {
  return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(normalizeShopifyShop(shop));
}

/**
 * Verify Shopify callback `hmac` over the query string (excluding hmac/signature).
 * Uses timing-safe compare. Returns false when inputs are missing/malformed.
 */
export function verifyShopifyOAuthHmac(
  searchParams: URLSearchParams,
  apiSecret: string
): boolean {
  const secret = apiSecret.trim();
  const hmac = searchParams.get("hmac")?.trim();
  if (!secret || !hmac || !/^[0-9a-f]+$/i.test(hmac)) return false;

  const pairs: string[] = [];
  for (const [key, value] of searchParams.entries()) {
    if (key === "hmac" || key === "signature") continue;
    pairs.push(`${key}=${value}`);
  }
  pairs.sort();
  const message = pairs.join("&");
  const digest = createHmac("sha256", secret).update(message).digest("hex");

  try {
    const a = Buffer.from(digest, "utf8");
    const b = Buffer.from(hmac, "utf8");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
