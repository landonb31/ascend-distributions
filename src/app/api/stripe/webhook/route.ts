import { headers } from "next/headers";
import Stripe from "stripe";
import { getStripe, getPlanFromPriceId, getStripeWebhookSecret } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/server";
import { logPlatformEvent } from "@/lib/ops/events";
import type { Subscription, SubscriptionPlan, SubscriptionStatus } from "@/types";

export const runtime = "nodejs";

async function findUserIdByCustomerId(customerId: string) {
  const supabase = await createServiceClient();
  const { data } = await supabase
    .from("subscriptions")
    .select("user_id")
    .eq("stripe_customer_id", customerId)
    .maybeSingle();

  return data?.user_id ?? null;
}

function resolveUserId(
  metadataUserId: string | undefined,
  customerId: string | Stripe.Customer | Stripe.DeletedCustomer | null
) {
  if (metadataUserId) return Promise.resolve(metadataUserId);
  if (typeof customerId === "string") return findUserIdByCustomerId(customerId);
  return Promise.resolve(null);
}

function mapStripeStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  const statusMap: Record<string, SubscriptionStatus> = {
    active: "active",
    canceled: "canceled",
    past_due: "past_due",
    trialing: "trialing",
    incomplete: "incomplete",
    incomplete_expired: "canceled",
    unpaid: "past_due",
    paused: "canceled",
  };
  return statusMap[status] || "incomplete";
}

async function updateSubscription(
  userId: string,
  data: {
    plan?: SubscriptionPlan;
    status?: SubscriptionStatus;
    stripeCustomerId?: string;
    stripeSubscriptionId?: string | null;
    stripePriceId?: string | null;
    currentPeriodStart?: string | null;
    currentPeriodEnd?: string | null;
    cancelAtPeriodEnd?: boolean;
  }
) {
  const supabase = await createServiceClient();

  const updatePayload: Partial<Subscription> = {};
  if (data.plan !== undefined) updatePayload.plan = data.plan;
  if (data.status !== undefined) updatePayload.status = data.status;
  if (data.stripeCustomerId !== undefined) updatePayload.stripe_customer_id = data.stripeCustomerId;
  if (data.stripeSubscriptionId !== undefined) updatePayload.stripe_subscription_id = data.stripeSubscriptionId;
  if (data.stripePriceId !== undefined) updatePayload.stripe_price_id = data.stripePriceId;
  if (data.currentPeriodStart !== undefined) updatePayload.current_period_start = data.currentPeriodStart;
  if (data.currentPeriodEnd !== undefined) updatePayload.current_period_end = data.currentPeriodEnd;
  if (data.cancelAtPeriodEnd !== undefined) updatePayload.cancel_at_period_end = data.cancelAtPeriodEnd;

  const { error } = await supabase
    .from("subscriptions")
    .update(updatePayload)
    .eq("user_id", userId);

  if (error) {
    console.error("Subscription update error:", error);
    throw error;
  }
}

function unixToIso(seconds: number | null | undefined): string | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) return null;
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

/** Stripe API versions may put period fields on the subscription or its items. */
function resolveSubscriptionPeriod(subscription: Stripe.Subscription) {
  const item = subscription.items?.data?.[0] as
    | (Stripe.SubscriptionItem & {
        current_period_start?: number;
        current_period_end?: number;
      })
    | undefined;

  const start =
    subscription.current_period_start ?? item?.current_period_start ?? null;
  const end = subscription.current_period_end ?? item?.current_period_end ?? null;

  return {
    currentPeriodStart: unixToIso(start),
    currentPeriodEnd: unixToIso(end),
  };
}

function resolveInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  if (typeof invoice.subscription === "string") return invoice.subscription;
  if (invoice.subscription && typeof invoice.subscription === "object") {
    return invoice.subscription.id;
  }

  const parent = (invoice as Stripe.Invoice & {
    parent?: {
      type?: string;
      subscription_details?: { subscription?: string | { id?: string } | null };
    } | null;
  }).parent;

  const nested = parent?.subscription_details?.subscription;
  if (typeof nested === "string") return nested;
  if (nested && typeof nested === "object" && nested.id) return nested.id;
  return null;
}

async function syncSubscriptionFromStripe(
  userId: string,
  subscription: Stripe.Subscription,
  stripeCustomerId?: string
) {
  const priceId = subscription.items.data[0]?.price.id;
  const plan = priceId ? getPlanFromPriceId(priceId) : "free";
  const period = resolveSubscriptionPeriod(subscription);
  const customerId =
    stripeCustomerId ||
    (typeof subscription.customer === "string" ? subscription.customer : undefined);

  await updateSubscription(userId, {
    plan,
    status: mapStripeStatus(subscription.status),
    ...(customerId ? { stripeCustomerId: customerId } : {}),
    stripeSubscriptionId: subscription.id,
    stripePriceId: priceId,
    currentPeriodStart: period.currentPeriodStart,
    currentPeriodEnd: period.currentPeriodEnd,
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
  });
}

export async function POST(request: Request) {
  const body = await request.text();
  const headersList = await headers();
  const signature = headersList.get("stripe-signature");

  if (!signature) {
    return new Response("Missing stripe-signature header", { status: 400 });
  }

  let event: Stripe.Event;

  try {
    const webhookSecret = getStripeWebhookSecret();
    if (!webhookSecret) {
      return new Response("Stripe webhook secret is not configured", { status: 503 });
    }

    event = getStripe().webhooks.constructEvent(
      body,
      signature,
      webhookSecret
    );
  } catch (err) {
    console.error("Webhook signature verification failed:", err);
    await logPlatformEvent({
      category: "webhook",
      severity: "error",
      source: "stripe.webhook",
      message: "Stripe webhook signature verification failed",
      metadata: {
        reason: err instanceof Error ? err.message.slice(0, 120) : "invalid_signature",
      },
    });
    return new Response("Invalid signature", { status: 400 });
  }

  let claimedEventId: string | null = null;

  try {
    const supabase = await createServiceClient();

    // Idempotency: claim this Stripe event id before side effects.
    // Duplicate deliveries (retries) return 200 without re-applying mutations.
    const { error: claimError } = await supabase.from("stripe_webhook_events").insert({
      id: event.id,
      event_type: event.type,
      livemode: Boolean(event.livemode),
    });

    if (claimError) {
      const duplicate =
        claimError.code === "23505" ||
        /duplicate|unique/i.test(claimError.message || "");
      if (duplicate) {
        return new Response(JSON.stringify({ received: true, duplicate: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      // Table missing in older environments — log and continue (fail-open for processing,
      // fail-closed once migration 011 is applied in production).
      console.error("Webhook idempotency claim failed:", claimError.message);
      await logPlatformEvent({
        category: "webhook",
        severity: "warning",
        source: "stripe.webhook",
        message: "Webhook idempotency table unavailable; processing without dedupe",
        metadata: { reason: claimError.message.slice(0, 120) },
      });
    } else {
      claimedEventId = event.id;
    }

    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.metadata?.supabase_user_id;

        if (!userId || session.mode !== "subscription") break;

        const subscriptionId =
          typeof session.subscription === "string"
            ? session.subscription
            : session.subscription?.id;

        if (!subscriptionId) break;

        const subscription = await getStripe().subscriptions.retrieve(subscriptionId);

        await syncSubscriptionFromStripe(
          userId,
          subscription,
          session.customer as string
        );
        break;
      }

      case "invoice.paid": {
        const invoice = event.data.object as Stripe.Invoice;
        const subscriptionId = resolveInvoiceSubscriptionId(invoice);

        if (!subscriptionId) break;

        const subscription = await getStripe().subscriptions.retrieve(subscriptionId);
        const userId =
          subscription.metadata?.supabase_user_id ||
          (await resolveUserId(undefined, subscription.customer));

        if (!userId) break;

        const customerId =
          typeof subscription.customer === "string" ? subscription.customer : undefined;

        await syncSubscriptionFromStripe(userId, subscription, customerId);
        break;
      }

      case "customer.subscription.updated": {
        const subscription = event.data.object as Stripe.Subscription;
        const userId =
          subscription.metadata?.supabase_user_id ||
          (await resolveUserId(undefined, subscription.customer));

        if (!userId) break;

        // Re-fetch so period fields are complete across Stripe API versions.
        const full = await getStripe().subscriptions.retrieve(subscription.id);
        await syncSubscriptionFromStripe(userId, full);
        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        const userId =
          subscription.metadata?.supabase_user_id ||
          (await resolveUserId(undefined, subscription.customer));

        if (!userId) break;

        await updateSubscription(userId, {
          plan: "free",
          status: "canceled",
          stripeSubscriptionId: null,
          stripePriceId: null,
          currentPeriodStart: null,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
        });
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const subscriptionId = resolveInvoiceSubscriptionId(invoice);

        if (!subscriptionId) break;

        const subscription = await getStripe().subscriptions.retrieve(subscriptionId);
        const userId =
          subscription.metadata?.supabase_user_id ||
          (await resolveUserId(undefined, subscription.customer));

        if (!userId) break;

        await updateSubscription(userId, {
          status: "past_due",
        });
        await logPlatformEvent({
          category: "billing",
          severity: "warning",
          source: "stripe.webhook",
          message: "Subscription payment failed",
          userId,
          metadata: { eventType: event.type },
        });
        break;
      }

      default:
        break;
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Webhook handler error:", error);
    // Release claim so Stripe retries can re-process after a transient failure.
    if (claimedEventId) {
      try {
        const supabase = await createServiceClient();
        await supabase.from("stripe_webhook_events").delete().eq("id", claimedEventId);
      } catch (releaseError) {
        console.error("Failed to release webhook idempotency claim:", releaseError);
      }
    }
    await logPlatformEvent({
      category: "webhook",
      severity: "critical",
      source: "stripe.webhook",
      message: "Stripe webhook handler failed",
      metadata: {
        reason: error instanceof Error ? error.message.slice(0, 120) : "handler_error",
      },
    });
    return new Response("Webhook handler failed", { status: 500 });
  }
}
