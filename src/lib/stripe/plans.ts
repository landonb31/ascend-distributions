import type { SubscriptionPlan } from "@/types";
import { getStripePriceEnv } from "./config";

function priceId(key: string) {
  return getStripePriceEnv(key);
}

/** Current Stripe-backed plans. New ASCEND tiers map onto these until new prices are configured. */
export function getStripePriceId(
  plan: SubscriptionPlan,
  interval: "monthly" | "yearly"
): string | null {
  // Checkout only resolves the public Stripe-backed plan IDs.
  // Aliases (starter/business) are display/history helpers — not checkout targets.
  if (plan === "standard") {
    return interval === "monthly"
      ? priceId("STRIPE_PRICE_STANDARD_MONTHLY")
      : priceId("STRIPE_PRICE_STANDARD_YEARLY");
  }

  if (plan === "pro") {
    return interval === "monthly"
      ? priceId("STRIPE_PRICE_PRO_MONTHLY")
      : priceId("STRIPE_PRICE_PRO_YEARLY");
  }

  return null;
}

export type PlanConfig = {
  name: string;
  monthlyPrice: number | null;
  yearlyPrice: number | null;
  description: string;
  features: string[];
  limits: {
    businesses: number | null;
    integrations: number | null;
    teamMembers: number | null;
  };
  stripePriceIds: { monthly: string | null; yearly: string | null };
};

export const PLANS: Record<SubscriptionPlan, PlanConfig> = {
  free: {
    name: "Starter",
    monthlyPrice: 0,
    yearlyPrice: 0,
    description: "Manual tracking for one organization getting started.",
    features: [
      "1 organization",
      "Up to 2 businesses",
      "Manual financial tracking",
      "Limited integrations",
    ],
    limits: { businesses: 2, integrations: 2, teamMembers: 1 },
    stripePriceIds: { monthly: null, yearly: null },
  },
  starter: {
    name: "Starter",
    monthlyPrice: null,
    yearlyPrice: null,
    description: "Configurable starter tier.",
    features: [
      "1 organization",
      "Up to 2 businesses",
      "Manual financial tracking",
      "Limited integrations",
    ],
    limits: { businesses: 2, integrations: 2, teamMembers: 1 },
    get stripePriceIds() {
      return {
        monthly: priceId("STRIPE_PRICE_STANDARD_MONTHLY"),
        yearly: priceId("STRIPE_PRICE_STANDARD_YEARLY"),
      };
    },
  },
  standard: {
    name: "Pro",
    /** Display USD; must match scripts/setup-stripe.mjs amounts. */
    monthlyPrice: 5,
    yearlyPrice: 20,
    description: "Expanded integrations and financial analytics.",
    features: [
      "Multiple businesses",
      "Expanded integrations",
      "AI agent tracking",
      "Financial analytics",
      "Advanced reporting",
    ],
    limits: { businesses: 10, integrations: 10, teamMembers: 5 },
    get stripePriceIds() {
      return {
        monthly: priceId("STRIPE_PRICE_STANDARD_MONTHLY"),
        yearly: priceId("STRIPE_PRICE_STANDARD_YEARLY"),
      };
    },
  },
  pro: {
    name: "Business",
    monthlyPrice: 10,
    yearlyPrice: 70,
    description: "Team collaboration with organization-wide analytics.",
    features: [
      "Multiple team members",
      "Advanced permissions",
      "Organization-wide analytics",
      "Expanded integration limits",
      "Advanced reporting",
    ],
    limits: { businesses: null, integrations: null, teamMembers: 25 },
    get stripePriceIds() {
      return {
        monthly: priceId("STRIPE_PRICE_PRO_MONTHLY"),
        yearly: priceId("STRIPE_PRICE_PRO_YEARLY"),
      };
    },
  },
  business: {
    name: "Business",
    monthlyPrice: 10,
    yearlyPrice: 70,
    description: "Team collaboration with organization-wide analytics.",
    features: [
      "Multiple team members",
      "Advanced permissions",
      "Organization-wide analytics",
      "Expanded integration limits",
      "Advanced reporting",
    ],
    limits: { businesses: null, integrations: null, teamMembers: 25 },
    get stripePriceIds() {
      return {
        monthly: priceId("STRIPE_PRICE_PRO_MONTHLY"),
        yearly: priceId("STRIPE_PRICE_PRO_YEARLY"),
      };
    },
  },
  enterprise: {
    name: "Enterprise",
    monthlyPrice: null,
    yearlyPrice: null,
    description: "Custom limits, priority support, and advanced organization controls.",
    features: [
      "Custom limits",
      "Advanced organization management",
      "Priority support",
      "Custom integration options",
    ],
    limits: { businesses: null, integrations: null, teamMembers: null },
    stripePriceIds: { monthly: null, yearly: null },
  },
};

export function getPlanFromPriceId(priceIdValue: string): SubscriptionPlan {
  if (
    priceIdValue === getStripePriceEnv("STRIPE_PRICE_STANDARD_MONTHLY") ||
    priceIdValue === getStripePriceEnv("STRIPE_PRICE_STANDARD_YEARLY")
  ) {
    return "standard";
  }
  if (
    priceIdValue === getStripePriceEnv("STRIPE_PRICE_PRO_MONTHLY") ||
    priceIdValue === getStripePriceEnv("STRIPE_PRICE_PRO_YEARLY")
  ) {
    return "pro";
  }
  return "free";
}
