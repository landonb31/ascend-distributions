import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe";
import {
  getStripeMode,
  getStripeSecretKey,
  getStripeTestModeStatus,
  isStripeTestModeRequested,
} from "@/lib/stripe/config";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limit = await enforceRateLimit("admin", request, user.id);
  const headers = rateLimitHeaders(limit);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again shortly." },
      { status: 429, headers }
    );
  }

  const { data: subscription } = await supabase
    .from("subscriptions")
    .select("stripe_customer_id")
    .eq("user_id", user.id)
    .single();

  if (!subscription?.stripe_customer_id) {
    return NextResponse.json(
      { error: "No billing account found. Upgrade to a paid plan first." },
      { status: 400, headers }
    );
  }

  if (isStripeTestModeRequested() && getStripeMode() !== "test") {
    const status = getStripeTestModeStatus();
    return NextResponse.json(
      {
        error: `Stripe test mode is enabled but incomplete. Missing: ${
          status.missing.join(", ") || "valid sk_test key"
        }. Live credentials were not used.`,
      },
      { status: 503, headers }
    );
  }

  if (!getStripeSecretKey()) {
    return NextResponse.json(
      { error: "Billing is not configured." },
      { status: 503, headers }
    );
  }

  const session = await getStripe().billingPortal.sessions.create({
    customer: subscription.stripe_customer_id,
    return_url: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/dashboard/settings`,
  });

  return NextResponse.json({ url: session.url }, { headers });
}
