"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check } from "lucide-react";
import { CheckoutButton } from "@/components/billing/checkout-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { PLANS } from "@/lib/stripe/plans";
import { cn } from "@/lib/utils";
import type { SubscriptionPlan } from "@/types";

interface PricingSectionProps {
  showAll?: boolean;
  isAuthenticated?: boolean;
  /** When false, paid plan CTAs do not start checkout (live billing not enabled). */
  paidCheckoutEnabled?: boolean;
}

const DISPLAY_PLAN_IDS: SubscriptionPlan[] = ["free", "standard", "pro"];

function PricingContent({
  isAuthenticated = false,
  paidCheckoutEnabled = false,
}: PricingSectionProps) {
  const searchParams = useSearchParams();
  const highlightedPlan = searchParams.get("plan") as SubscriptionPlan | null;
  const defaultInterval = searchParams.get("interval") === "yearly" ? "yearly" : "monthly";
  const [interval, setInterval] = useState<"monthly" | "yearly">(defaultInterval);

  const displayPlans = DISPLAY_PLAN_IDS.map((id) => ({
    id,
    ...PLANS[id],
    popular: id === "standard",
  }));

  return (
    <section className="py-24 sm:py-32">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-16 text-center">
          <p className="mb-3 text-sm font-medium text-sky-400">Pricing</p>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Configurable plans for growing operators
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-zinc-500">
            Start with manual tracking. Upgrade when you need more businesses, integrations, and team seats.
            Final pricing can be configured without rewriting ASCEND.
          </p>

          <div className="mt-8 inline-flex items-center rounded-full border border-white/10 bg-white/[0.03] p-1">
            {(["monthly", "yearly"] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setInterval(value)}
                className={cn(
                  "rounded-full px-4 py-2 text-sm font-medium capitalize transition-colors",
                  interval === value
                    ? "bg-sky-600 text-white"
                    : "text-zinc-400 hover:text-zinc-100"
                )}
              >
                {value}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          {displayPlans.map((plan) => {
            const price = interval === "monthly" ? plan.monthlyPrice : plan.yearlyPrice;
            const isHighlighted = highlightedPlan === plan.id;

            return (
              <Card
                key={plan.id}
                glass
                className={cn(
                  "relative flex h-full flex-col border-white/10",
                  (plan.popular || isHighlighted) && "border-sky-500/30"
                )}
              >
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="rounded-full bg-sky-600 px-4 py-1 text-xs font-semibold text-white">
                      Recommended
                    </span>
                  </div>
                )}
                <CardHeader>
                  <CardTitle>{plan.name}</CardTitle>
                  <CardDescription className="space-y-2">
                    <span className="block text-3xl font-bold text-foreground">
                      {price === null || price === undefined
                        ? "Configurable"
                        : price === 0
                          ? "$0"
                          : `$${price}`}
                    </span>
                    <span className="block text-sm text-zinc-500">{plan.description}</span>
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col">
                  <ul className="flex-1 space-y-3">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2 text-sm text-zinc-300">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                        {feature}
                      </li>
                    ))}
                  </ul>
                  {plan.id === "free" ? (
                    <Button asChild variant="outline" className="mt-8 w-full border-white/15">
                      <Link href={isAuthenticated ? "/dashboard" : "/register"}>Start free</Link>
                    </Button>
                  ) : paidCheckoutEnabled ? (
                    <CheckoutButton
                      plan={plan.id}
                      interval={interval}
                      isAuthenticated={isAuthenticated}
                      className="mt-8 w-full"
                      variant={plan.popular ? "default" : "outline"}
                    >
                      {isAuthenticated ? `Upgrade to ${plan.name}` : "Get started"}
                    </CheckoutButton>
                  ) : (
                    <Button asChild variant="outline" className="mt-8 w-full border-white/15">
                      <Link href="/contact">Ask about {plan.name}</Link>
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function PricingSection(props: PricingSectionProps) {
  return (
    <Suspense>
      <PricingContent {...props} />
    </Suspense>
  );
}
