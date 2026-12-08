/**
 * Stripe configuration.
 *
 * Live credentials in .env.local are left untouched.
 * To use test mode without removing live keys, set:
 *   STRIPE_USE_TEST_MODE=true
 *   STRIPE_SECRET_KEY_TEST=sk_test_...
 *   NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY_TEST=pk_test_...
 *   STRIPE_WEBHOOK_SECRET_TEST=whsec_...
 *   STRIPE_PRICE_*_TEST=price_...  (optional; falls back to non-_TEST prices)
 */

function truthy(value: string | undefined) {
  return ["1", "true", "yes", "on"].includes((value || "").toLowerCase());
}

export function isStripeTestModeRequested() {
  return truthy(process.env.STRIPE_USE_TEST_MODE);
}

function pick(primary: string | undefined, fallback: string | undefined) {
  return primary || fallback || null;
}

export function getStripeSecretKey() {
  if (isStripeTestModeRequested()) {
    return pick(process.env.STRIPE_SECRET_KEY_TEST, undefined);
  }
  return process.env.STRIPE_SECRET_KEY || null;
}

export function getStripePublishableKey() {
  if (isStripeTestModeRequested()) {
    return pick(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY_TEST, undefined);
  }
  return process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || null;
}

export function getStripeWebhookSecret() {
  if (isStripeTestModeRequested()) {
    return pick(process.env.STRIPE_WEBHOOK_SECRET_TEST, undefined);
  }
  return process.env.STRIPE_WEBHOOK_SECRET || null;
}

export function getStripePriceEnv(name: string) {
  // In test mode never fall back to live price IDs — that would mix environments.
  if (isStripeTestModeRequested()) {
    return process.env[`${name}_TEST`] || null;
  }
  return process.env[name] || null;
}

/** Human-readable status for operators verifying test-mode readiness. */
export function getStripeTestModeStatus() {
  const requested = isStripeTestModeRequested();
  const required = [
    "STRIPE_SECRET_KEY_TEST",
    "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY_TEST",
    "STRIPE_WEBHOOK_SECRET_TEST",
    "STRIPE_PRICE_STANDARD_MONTHLY_TEST",
    "STRIPE_PRICE_STANDARD_YEARLY_TEST",
    "STRIPE_PRICE_PRO_MONTHLY_TEST",
    "STRIPE_PRICE_PRO_YEARLY_TEST",
  ] as const;

  const missing = required.filter((key) => !process.env[key]);
  const secret = getStripeSecretKey();
  const mode = getStripeMode();

  return {
    requested,
    configured: requested && missing.length === 0 && mode === "test",
    mode,
    secretPrefix: secret ? secret.slice(0, 7) : null,
    missing: [...missing],
    liveCredentialsUntouched: true,
  };
}

export function getStripeMode(): "test" | "live" | "unconfigured" {
  const secret = getStripeSecretKey();
  if (!secret) return "unconfigured";
  if (secret.startsWith("sk_test_")) return "test";
  if (secret.startsWith("sk_live_")) return "live";
  return "unconfigured";
}

export function isStripeConfigured() {
  return Boolean(
    getStripeSecretKey() &&
      getStripePublishableKey() &&
      getStripePriceEnv("STRIPE_PRICE_STANDARD_MONTHLY") &&
      getStripePriceEnv("STRIPE_PRICE_STANDARD_YEARLY") &&
      getStripePriceEnv("STRIPE_PRICE_PRO_MONTHLY") &&
      getStripePriceEnv("STRIPE_PRICE_PRO_YEARLY")
  );
}

/**
 * Public paid checkout requires an explicit production opt-in.
 * Live Stripe keys alone do not enable customer charging.
 * Set ASCEND_ENABLE_LIVE_CHECKOUT=true only when Live Mode billing is approved.
 * Test Mode remains available for operators when ASCEND_ALLOW_TEST_CHECKOUT=true.
 */
export function isCustomerPaidCheckoutEnabled() {
  if (!isStripeConfigured()) return false;
  if (getStripeMode() === "live") {
    return truthy(process.env.ASCEND_ENABLE_LIVE_CHECKOUT);
  }
  return truthy(process.env.ASCEND_ALLOW_TEST_CHECKOUT);
}
