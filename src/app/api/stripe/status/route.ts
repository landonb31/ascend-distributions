import { apiSuccess, getAuthContext } from "@/lib/api";
import {
  getStripeMode,
  getStripeTestModeStatus,
  isStripeConfigured,
  isStripeTestModeRequested,
} from "@/lib/stripe/config";
import { getStripePriceId } from "@/lib/stripe/plans";

/** Authenticated operator status for Stripe test-mode readiness (no secrets returned). */
export async function GET() {
  const auth = await getAuthContext();
  if ("error" in auth) return auth.error;

  const status = getStripeTestModeStatus();
  const priceMap = {
    standardMonthly: Boolean(getStripePriceId("standard", "monthly")),
    standardYearly: Boolean(getStripePriceId("standard", "yearly")),
    proMonthly: Boolean(getStripePriceId("pro", "monthly")),
    proYearly: Boolean(getStripePriceId("pro", "yearly")),
  };

  return apiSuccess({
    testModeRequested: isStripeTestModeRequested(),
    mode: getStripeMode(),
    configured: isStripeConfigured(),
    testModeReady: status.configured,
    missing: status.missing,
    priceMap,
    liveCredentialsUntouched: true,
    note:
      status.configured
        ? "Stripe test mode is ready. Use test cards only."
        : "Add STRIPE_*_TEST credentials and STRIPE_USE_TEST_MODE=true to run billing verification. Live keys are not used.",
  });
}
