import Stripe from "stripe";
import { getPlanFromPriceId, getStripePriceId, PLANS } from "./plans";
import { getStripeMode, getStripeSecretKey } from "./config";

let stripeClient: Stripe | null = null;

export function getStripe(): Stripe {
  if (!stripeClient) {
    const key = getStripeSecretKey();
    if (!key) {
      throw new Error(
        getStripeMode() === "unconfigured" && process.env.STRIPE_USE_TEST_MODE === "true"
          ? "Stripe test mode is enabled but STRIPE_SECRET_KEY_TEST is not configured"
          : "STRIPE_SECRET_KEY is not configured"
      );
    }
    if (process.env.STRIPE_USE_TEST_MODE === "true" && !key.startsWith("sk_test_")) {
      throw new Error("STRIPE_USE_TEST_MODE requires a sk_test_ secret key");
    }
    stripeClient = new Stripe(key, { typescript: true });
  }
  return stripeClient;
}

export { PLANS, getPlanFromPriceId, getStripePriceId };
export {
  isStripeConfigured,
  getStripePublishableKey,
  getStripeWebhookSecret,
  getStripeMode,
  isStripeTestModeRequested,
  getStripeTestModeStatus,
} from "./config";

export async function getOrCreateStripeCustomer(
  userId: string,
  email: string,
  existingCustomerId?: string | null
): Promise<string> {
  if (existingCustomerId) return existingCustomerId;

  const stripe = getStripe();
  const customer = await stripe.customers.create({
    email,
    metadata: { supabase_user_id: userId },
  });

  return customer.id;
}
