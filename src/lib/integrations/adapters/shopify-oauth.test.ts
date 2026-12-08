import { createHmac } from "crypto";
import { describe, expect, it } from "vitest";
import {
  isValidShopifyShopDomain,
  normalizeShopifyShop,
  verifyShopifyOAuthHmac,
} from "./shopify-oauth";

function sign(params: Record<string, string>, secret: string) {
  const message = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHmac("sha256", secret).update(message).digest("hex");
}

describe("shopify oauth hmac", () => {
  it("normalizes and validates shop domains", () => {
    expect(normalizeShopifyShop("Demo-Shop")).toBe("demo-shop.myshopify.com");
    expect(normalizeShopifyShop("https://Demo-Shop.myshopify.com/")).toBe(
      "demo-shop.myshopify.com"
    );
    expect(isValidShopifyShopDomain("demo-shop.myshopify.com")).toBe(true);
    expect(isValidShopifyShopDomain("evil.com")).toBe(false);
    expect(isValidShopifyShopDomain("demo_shop.myshopify.com")).toBe(false);
  });

  it("accepts a correctly signed callback query", () => {
    const secret = "shpss_test_secret";
    const params = {
      code: "abc123",
      shop: "demo-shop.myshopify.com",
      state: "nonce",
      timestamp: "1710000000",
    };
    const hmac = sign(params, secret);
    const qs = new URLSearchParams({ ...params, hmac });
    expect(verifyShopifyOAuthHmac(qs, secret)).toBe(true);
  });

  it("rejects tampered or missing hmac", () => {
    const secret = "shpss_test_secret";
    const params = {
      code: "abc123",
      shop: "demo-shop.myshopify.com",
      state: "nonce",
      timestamp: "1710000000",
    };
    const hmac = sign(params, secret);
    const bad = new URLSearchParams({ ...params, hmac, code: "tampered" });
    expect(verifyShopifyOAuthHmac(bad, secret)).toBe(false);
    expect(verifyShopifyOAuthHmac(new URLSearchParams(params), secret)).toBe(false);
    expect(verifyShopifyOAuthHmac(new URLSearchParams({ ...params, hmac }), "")).toBe(false);
  });
});
