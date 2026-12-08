import Link from "next/link";
import { PageHeader } from "@/components/ascend/page-header";
import { Button } from "@/components/ui/button";
import { BillingPortalButton } from "@/components/billing/billing-portal-button";
import { PLANS, getPlanFromPriceId } from "@/lib/stripe/plans";
import {
  getStripeMode,
  getStripeTestModeStatus,
  isCustomerPaidCheckoutEnabled,
  isStripeConfigured,
} from "@/lib/stripe/config";
import { createClient } from "@/lib/supabase/server";
import { resolveActiveOrganization } from "@/lib/organizations";
import {
  countOrgUsage,
  getUserSubscription,
  usageLimitFor,
} from "@/lib/security/subscription";
import { formatCurrency } from "@/lib/utils";

export const metadata = { title: "Subscription" };

function formatLimit(value: number | null) {
  return value === null ? "Unlimited" : String(value);
}

function UsageRow({
  label,
  current,
  limit,
}: {
  label: string;
  current: number;
  limit: number | null;
}) {
  const over = limit !== null && current >= limit;
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] px-3 py-2.5 text-sm">
      <span className="text-zinc-400">{label}</span>
      <span className={over ? "text-amber-300" : "text-zinc-100"}>
        {current} / {formatLimit(limit)}
      </span>
    </div>
  );
}

export default async function SubscriptionPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const subscription = await getUserSubscription(supabase, user.id);
  const planKey = subscription.plan;
  const plan = PLANS[planKey] || PLANS.free;

  const { data: rawSub } = await supabase
    .from("subscriptions")
    .select(
      "plan, status, current_period_end, cancel_at_period_end, stripe_price_id, stripe_subscription_id, stripe_customer_id, updated_at"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  const pricePlan = rawSub?.stripe_price_id
    ? getPlanFromPriceId(rawSub.stripe_price_id)
    : null;

  let billingInterval: "monthly" | "yearly" | "unknown" = "unknown";
  const priceId = rawSub?.stripe_price_id || "";
  if (priceId) {
    if (
      priceId === process.env.STRIPE_PRICE_STANDARD_YEARLY ||
      priceId === process.env.STRIPE_PRICE_STANDARD_YEARLY_TEST ||
      priceId === process.env.STRIPE_PRICE_PRO_YEARLY ||
      priceId === process.env.STRIPE_PRICE_PRO_YEARLY_TEST
    ) {
      billingInterval = "yearly";
    } else if (
      priceId === process.env.STRIPE_PRICE_STANDARD_MONTHLY ||
      priceId === process.env.STRIPE_PRICE_STANDARD_MONTHLY_TEST ||
      priceId === process.env.STRIPE_PRICE_PRO_MONTHLY ||
      priceId === process.env.STRIPE_PRICE_PRO_MONTHLY_TEST
    ) {
      billingInterval = "monthly";
    }
  }

  const { active: org } = await resolveActiveOrganization(user.id);
  const usage = {
    businesses: org ? await countOrgUsage(supabase, org.id, "businesses") : 0,
    teamMembers: org ? await countOrgUsage(supabase, org.id, "teamMembers") : 0,
    agents: org ? await countOrgUsage(supabase, org.id, "agents") : 0,
    integrations: org ? await countOrgUsage(supabase, org.id, "integrations") : 0,
    software: org ? await countOrgUsage(supabase, org.id, "software") : 0,
  };

  const stripeStatus = getStripeTestModeStatus();
  const billingReady = isStripeConfigured() && getStripeMode() !== "unconfigured";
  const paidCheckoutEnabled = isCustomerPaidCheckoutEnabled();
  const hasCustomer = Boolean(rawSub?.stripe_customer_id);

  const upgradePlans = (["standard", "pro"] as const).filter((key) => key !== planKey);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Subscription"
        description="Plan status, usage against limits, and upgrade paths for ASCEND."
      />

      <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-zinc-500">Current plan</p>
            <h2 className="mt-1 text-2xl font-semibold text-zinc-50">{plan.name}</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Status: <span className="capitalize text-zinc-300">{subscription.status}</span>
              {billingInterval !== "unknown" && (
                <>
                  {" "}
                  · Billing:{" "}
                  <span className="text-zinc-300">
                    {billingInterval === "yearly" ? "Annual" : "Monthly"}
                  </span>
                </>
              )}
            </p>
            {subscription.cancelAtPeriodEnd && (
              <p className="mt-2 text-sm text-amber-300">
                Cancels at period end
                {subscription.currentPeriodEnd
                  ? ` (${new Date(subscription.currentPeriodEnd).toLocaleDateString()})`
                  : ""}
              </p>
            )}
            {subscription.currentPeriodEnd && !subscription.cancelAtPeriodEnd && (
              <p className="mt-2 text-xs text-zinc-500">
                Current period ends {new Date(subscription.currentPeriodEnd).toLocaleDateString()}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {paidCheckoutEnabled ? (
              <Button asChild className="bg-sky-600 hover:bg-sky-500">
                <Link href="/dashboard/subscribe?plan=standard&interval=monthly">
                  Upgrade / change plan
                </Link>
              </Button>
            ) : (
              <Button asChild variant="outline" className="border-white/15">
                <Link href="/contact">Ask about upgrades</Link>
              </Button>
            )}
            {hasCustomer && <BillingPortalButton />}
          </div>
        </div>
        {plan.monthlyPrice != null && planKey !== "free" && (
          <p className="text-sm text-zinc-300">
            Price:{" "}
            {billingInterval === "yearly" && plan.yearlyPrice != null
              ? `${formatCurrency(plan.yearlyPrice)}/yr`
              : `${formatCurrency(plan.monthlyPrice)}/mo`}
            {subscription.currentPeriodEnd && !subscription.cancelAtPeriodEnd
              ? ` · Renews ${new Date(subscription.currentPeriodEnd).toLocaleDateString()}`
              : ""}
          </p>
        )}
        <p className="text-sm text-zinc-400">{plan.description}</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {plan.features.map((feature) => (
            <li key={feature} className="text-sm text-zinc-400">
              • {feature}
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-6 space-y-3">
        <div>
          <h3 className="text-sm font-medium text-zinc-200">Usage</h3>
          <p className="mt-1 text-sm text-zinc-500">
            Counts for {org?.name || "your active organization"}. Limits follow your account plan.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <UsageRow
            label="Businesses"
            current={usage.businesses}
            limit={usageLimitFor(planKey, "businesses")}
          />
          <UsageRow
            label="Team members"
            current={usage.teamMembers}
            limit={usageLimitFor(planKey, "teamMembers")}
          />
          <UsageRow
            label="AI agents"
            current={usage.agents}
            limit={usageLimitFor(planKey, "agents")}
          />
          <UsageRow
            label="Integrations"
            current={usage.integrations}
            limit={usageLimitFor(planKey, "integrations")}
          />
          <UsageRow
            label="Software apps"
            current={usage.software}
            limit={usageLimitFor(planKey, "software")}
          />
        </div>
      </div>

      <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-6 space-y-4">
        <h3 className="text-sm font-medium text-zinc-200">Upgrade options</h3>
        <div className="grid gap-4 lg:grid-cols-2">
          {upgradePlans.map((key) => {
            const p = PLANS[key];
            return (
              <div
                key={key}
                className="rounded-xl border border-white/[0.08] bg-zinc-950/60 p-4 space-y-3"
              >
                <div>
                  <p className="text-lg font-semibold text-zinc-50">{p.name}</p>
                  <p className="text-sm text-zinc-500">{p.description}</p>
                  <p className="mt-2 text-sm text-zinc-300">
                    {p.monthlyPrice != null
                      ? `${formatCurrency(p.monthlyPrice)}/mo`
                      : "Configurable pricing"}
                    {p.yearlyPrice != null ? ` · ${formatCurrency(p.yearlyPrice)}/yr` : ""}
                  </p>
                </div>
                <ul className="space-y-1">
                  {p.features.map((f) => (
                    <li key={f} className="text-sm text-zinc-400">
                      • {f}
                    </li>
                  ))}
                </ul>
                {paidCheckoutEnabled ? (
                  <Button asChild className="bg-sky-600 hover:bg-sky-500">
                    <Link href={`/dashboard/subscribe?plan=${key}&interval=monthly`}>
                      Choose {p.name}
                    </Link>
                  </Button>
                ) : (
                  <Button asChild variant="outline" className="border-white/15">
                    <Link href="/contact">Ask about {p.name}</Link>
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-6 space-y-3">
        <h3 className="text-sm font-medium text-zinc-200">Cancellation & billing portal</h3>
        {hasCustomer ? (
          <p className="text-sm text-zinc-400">
            Use Manage billing to update payment methods, change plans (upgrade/downgrade), view
            invoices, or cancel at period end.
            {pricePlan ? ` Mapped Stripe price plan: ${PLANS[pricePlan]?.name || pricePlan}.` : ""}
          </p>
        ) : (
          <p className="text-sm text-zinc-500">
            No Stripe customer is linked yet. Portal and cancellation options appear after a
            successful checkout.
          </p>
        )}
        {hasCustomer && (
          <div className="pt-1">
            <BillingPortalButton />
          </div>
        )}
        {!paidCheckoutEnabled && (
          <p className="text-sm text-amber-300/90">
            Public paid checkout is not enabled. Live Stripe billing has not been activated.
            {billingReady && getStripeMode() === "test"
              ? " Test Mode remains available for operators only when ASCEND_ALLOW_TEST_CHECKOUT is set."
              : !billingReady && stripeStatus.missing.length
                ? ` Missing: ${stripeStatus.missing.join(", ")}.`
                : ""}
          </p>
        )}
        {!billingReady && paidCheckoutEnabled && (
          <p className="text-sm text-amber-300/90">
            Stripe {stripeStatus.requested ? "test mode" : "billing"} is not fully configured
            {stripeStatus.missing.length
              ? ` (missing ${stripeStatus.missing.join(", ")})`
              : ""}
            .
          </p>
        )}
      </div>
    </div>
  );
}
