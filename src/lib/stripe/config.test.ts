import { afterEach, describe, expect, it } from "vitest";
import {
  getStripeMode,
  getStripePriceEnv,
  getStripeSecretKey,
  getStripeTestModeStatus,
  isCustomerPaidCheckoutEnabled,
  isStripeTestModeRequested,
} from "./config";

const KEYS = [
  "STRIPE_USE_TEST_MODE",
  "STRIPE_SECRET_KEY",
  "STRIPE_SECRET_KEY_TEST",
  "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY_TEST",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_WEBHOOK_SECRET_TEST",
  "STRIPE_PRICE_STANDARD_MONTHLY",
  "STRIPE_PRICE_STANDARD_MONTHLY_TEST",
  "STRIPE_PRICE_STANDARD_YEARLY",
  "STRIPE_PRICE_PRO_MONTHLY",
  "STRIPE_PRICE_PRO_YEARLY",
  "ASCEND_ENABLE_LIVE_CHECKOUT",
  "ASCEND_ALLOW_TEST_CHECKOUT",
] as const;

const snapshot: Record<string, string | undefined> = {};

afterEach(() => {
  for (const key of KEYS) {
    if (key in snapshot) {
      const value = snapshot[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
      delete snapshot[key];
    }
  }
});

function setEnv(key: (typeof KEYS)[number], value: string | undefined) {
  if (!(key in snapshot)) snapshot[key] = process.env[key];
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

describe("stripe test mode isolation", () => {
  it("does not use live secret when test mode is requested", () => {
    setEnv("STRIPE_USE_TEST_MODE", "true");
    setEnv("STRIPE_SECRET_KEY", "sk_live_example");
    setEnv("STRIPE_SECRET_KEY_TEST", undefined);
    expect(isStripeTestModeRequested()).toBe(true);
    expect(getStripeSecretKey()).toBeNull();
    expect(getStripeMode()).toBe("unconfigured");
  });

  it("uses test secret only in test mode", () => {
    setEnv("STRIPE_USE_TEST_MODE", "true");
    setEnv("STRIPE_SECRET_KEY", "sk_live_example");
    setEnv("STRIPE_SECRET_KEY_TEST", "sk_test_example");
    expect(getStripeSecretKey()).toBe("sk_test_example");
    expect(getStripeMode()).toBe("test");
  });

  it("does not fall back to live price ids in test mode", () => {
    setEnv("STRIPE_USE_TEST_MODE", "true");
    setEnv("STRIPE_PRICE_STANDARD_MONTHLY", "price_live");
    setEnv("STRIPE_PRICE_STANDARD_MONTHLY_TEST", undefined);
    expect(getStripePriceEnv("STRIPE_PRICE_STANDARD_MONTHLY")).toBeNull();
  });

  it("reports missing test credentials", () => {
    setEnv("STRIPE_USE_TEST_MODE", "true");
    for (const key of KEYS) {
      if (key !== "STRIPE_USE_TEST_MODE") setEnv(key, undefined);
    }
    const status = getStripeTestModeStatus();
    expect(status.requested).toBe(true);
    expect(status.configured).toBe(false);
    expect(status.missing.length).toBeGreaterThan(0);
    expect(status.liveCredentialsUntouched).toBe(true);
  });

  it("keeps live checkout disabled unless ASCEND_ENABLE_LIVE_CHECKOUT=true", () => {
    setEnv("STRIPE_USE_TEST_MODE", "false");
    setEnv("STRIPE_SECRET_KEY", "sk_live_example");
    setEnv("NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", "pk_live_example");
    setEnv("STRIPE_PRICE_STANDARD_MONTHLY", "price_sm");
    setEnv("STRIPE_PRICE_STANDARD_YEARLY", "price_sy");
    setEnv("STRIPE_PRICE_PRO_MONTHLY", "price_pm");
    setEnv("STRIPE_PRICE_PRO_YEARLY", "price_py");
    setEnv("ASCEND_ENABLE_LIVE_CHECKOUT", undefined);
    expect(isCustomerPaidCheckoutEnabled()).toBe(false);

    setEnv("ASCEND_ENABLE_LIVE_CHECKOUT", "true");
    expect(isCustomerPaidCheckoutEnabled()).toBe(true);
  });
});
