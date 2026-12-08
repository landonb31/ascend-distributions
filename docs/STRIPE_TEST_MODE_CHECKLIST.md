# ASCEND — Stripe test-mode setup checklist

Do **not** use live Stripe credentials for launch verification.
Do **not** invent price IDs — create them in Stripe Test mode (or via `npm run setup:stripe`).

## Required environment variables

Add these to `.env.local` (leave any `sk_live_` / `pk_live_` / live `price_` values untouched):

```bash
STRIPE_USE_TEST_MODE=true
STRIPE_SECRET_KEY_TEST=sk_test_...
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY_TEST=pk_test_...
STRIPE_WEBHOOK_SECRET_TEST=whsec_...
STRIPE_PRICE_STANDARD_MONTHLY_TEST=price_...
STRIPE_PRICE_STANDARD_YEARLY_TEST=price_...
STRIPE_PRICE_PRO_MONTHLY_TEST=price_...
STRIPE_PRICE_PRO_YEARLY_TEST=price_...
```

When `STRIPE_USE_TEST_MODE=true`, ASCEND never falls back to live secrets or live price IDs.

## Product / price structure (app mapping)

| App plan key | UI name | Stripe product | Monthly | Yearly | Env vars |
|--------------|---------|----------------|---------|--------|----------|
| `standard` | Pro | ASCEND — Standard | **$5.00** | **$20.00** | `STRIPE_PRICE_STANDARD_*_TEST` |
| `pro` | Business | ASCEND — Pro | **$10.00** | **$70.00** | `STRIPE_PRICE_PRO_*_TEST` |

Lookup keys used by `npm run setup:stripe`:

- `ascend_standard_monthly` / `ascend_standard_yearly`
- `ascend_pro_monthly` / `ascend_pro_yearly`

Currency: **USD**, recurring interval count **1**.

## Recommended path A — automated product creation

1. Open [Stripe Dashboard](https://dashboard.stripe.com/test/apikeys) → toggle **Test mode**.
2. Copy **Secret key** (`sk_test_…`) → `STRIPE_SECRET_KEY_TEST`.
3. Copy **Publishable key** (`pk_test_…`) → `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY_TEST`.
4. Set `STRIPE_USE_TEST_MODE=true` in `.env.local`.
5. Run:

```bash
npm run setup:stripe
```

This creates/finds Standard + Pro products and writes the four `STRIPE_PRICE_*_TEST` values. It refuses live secrets.

## Path B — manual Dashboard creation

1. Stripe Dashboard → **Test mode** ON.
2. Products → **Add product** ×2:

   **ASCEND — Standard**
   - Recurring price: `$5.00` / month
   - Recurring price: `$20.00` / year

   **ASCEND — Pro**
   - Recurring price: `$10.00` / month
   - Recurring price: `$70.00` / year

3. Copy each Price ID (`price_…`) into the matching `*_TEST` env var above.
4. Optional metadata on products: `ascend_plan=standard|pro`, `app=ascend`.

## Webhook (required for activation / sync)

### Local development (Stripe CLI)

```bash
stripe listen --forward-to localhost:3000/api/stripe/webhook
```

Copy the CLI `whsec_…` → `STRIPE_WEBHOOK_SECRET_TEST`.

### Or Dashboard endpoint

1. Developers → Webhooks → **Add endpoint** (Test mode).
2. URL: `https://<tunnel-or-staging>/api/stripe/webhook`
3. Events:
   - `checkout.session.completed`
   - `invoice.paid`
   - `invoice.payment_failed`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
4. Copy signing secret → `STRIPE_WEBHOOK_SECRET_TEST`.

## Customer portal

Stripe Dashboard (Test mode) → Settings → Billing → **Customer portal** → enable subscription cancel / plan changes as needed for upgrade, downgrade, and cancellation tests.

## Readiness check

Restart the app, then as an authenticated user:

```bash
curl -s http://localhost:3000/api/stripe/status
```

Expect `testModeReady: true` / Launch Control → Stripe test configuration **READY**.

## Verification flows (only after credentials exist)

| Flow | How |
|------|-----|
| Checkout monthly | `/dashboard/subscribe?plan=standard&interval=monthly` — card `4242 4242 4242 4242` |
| Checkout yearly | `…&interval=yearly` |
| Activation | Webhook updates `subscriptions` plan/status |
| Upgrade / downgrade | Billing portal plan change, or new checkout |
| Cancellation | Portal → cancel at period end |
| Failed payment | Card `4000 0000 0000 0341` → expect `past_due` |
| Portal | `/dashboard/subscription` → Manage billing |
| Sync | `/api/stripe/status` + subscription page usage/limits |

## Plan limit matrix (enforcement)

| Plan | Businesses | Team | Agents | Software | Integrations |
|------|------------|------|--------|----------|--------------|
| free / Starter | 2 | 1 | 3 | 3 | 2 |
| standard (UI: Pro) | 10 | 5 | 25 | 25 | 10 |
| pro (UI: Business) | Unlimited | 25 | Unlimited | Unlimited | Unlimited |

## Status

As of the latest inspection: **all eight test variables were MISSING**. Live keys may exist and must remain untouched until test mode is fully configured.
