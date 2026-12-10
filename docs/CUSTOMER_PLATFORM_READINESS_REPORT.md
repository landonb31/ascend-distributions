# ASCEND — Customer Platform Readiness Report

**Product:** ASCEND (ASCEND Systems LLC)  
**Production URL:** https://ascenddistributions.com  
**Vercel Project:** `ascend-distributions` (`landonb31` Hobby)  
**Git Repository:** `landonb31/ascend-distributions` (`main`)  
**Supabase Project (Production & Verified):** `xmlkztmaiiuqbfksunwb.supabase.co`  
**Last Updated:** 2026-12-10 (Launch Preparation Audit — Phases 1–5)  
**Stripe Live Mode Checkout:** Disabled (`ASCEND_ENABLE_LIVE_CHECKOUT` unset; APIs return `503`)  
**Production DB Migrations Applied:** All `006`–`013` already present; zero mutations made

---

## 1. Executive Summary

ASCEND's public website and multi-tenant customer platform are deployed and live at **https://ascenddistributions.com**, with core customer workflows and cross-organization isolation verified end-to-end against production.

The Phase 1–4 production launch audit uncovered **three P0 blockers** that must be cleared (with your approval) before inviting the first paying customer:
1. **Supabase Auth Site URL is still `http://localhost:3000` with 0 Redirect URLs allowlisted** — password reset and email confirmation links from Supabase Auth will redirect production users to localhost until updated in the Supabase Dashboard.
2. **Stripe Live Customer Portal has 0 configurations** — Live products, prices, and webhook are already configured, but clicking "Billing Portal" in Live Mode will fail until a default Live Customer Portal configuration is created in Stripe.
3. **No Privacy Policy (`/privacy`) or Terms of Service (`/terms`) pages exist** (both return `404`), and `CREDENTIALS_ENCRYPTION_KEY` is not yet set in Vercel Production (keeping integrations safely disabled).

Safe application-level fixes shipped during this launch-prep pass:
- Closed an **open-redirect vulnerability** in `/auth/callback` (`sanitizeAuthNextPath()`).
- Fixed a **PKCE password recovery bug** in `/forgot-password` so recovery links route through `/auth/callback?next=%2Freset-password` and exchange the PKCE code for a session before reaching `/reset-password`.
- Previously deployed (`11a4157`, `3d200de`): enforced `isCustomerPaidCheckoutEnabled()` (`503`) on `/api/stripe/checkout` & `/api/stripe/subscribe`, gated Settings checkout buttons, added `PATCH`/`DELETE /api/businesses/[id]` + edit/delete UI, sanitized CSV report exports against formula injection, and guarded non-UUID IDs in `assertResourceInOrg()`.

---

## 2. Phase 1 — Production Configuration & Email Audit

### Vercel Production Environment Variables (Verified Names Only — No Secrets Exposed)

| Variable | In Vercel Production | Verified Status |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | Present (Added Jun 17) | Present — confirm value equals `https://ascenddistributions.com` (not a preview/localhost URL) |
| `NEXT_PUBLIC_APP_NAME` | Present (Added Jun 17) | Present — confirm brand name (`ASCEND`) |
| `RESEND_API_KEY` | Present | Present & valid |
| `RESEND_FROM_EMAIL` | Present (Added Jun 17) | Present — note local `.env.local` still uses legacy display name `"Ascend Distributions <noreply@ascenddistributions.com>"`; recommend `"ASCEND <noreply@ascenddistributions.com>"` |
| `CONTACT_EMAIL` | Present (Added Jun 17) | Present |
| `NEXT_PUBLIC_SUPABASE_URL` | Present | Verified pointing to `xmlkztmaiiuqbfksunwb.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Present | Present |
| `SUPABASE_SERVICE_ROLE_KEY` | Present | Present |
| `STRIPE_SECRET_KEY` | Present | Present |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Present | Present |
| `STRIPE_WEBHOOK_SECRET` | Present | Present |
| `STRIPE_PRICE_STANDARD_MONTHLY` | Present | Present |
| `STRIPE_PRICE_STANDARD_YEARLY` | Present | Present |
| `STRIPE_PRICE_PRO_MONTHLY` | Present | Present |
| `STRIPE_PRICE_PRO_YEARLY` | Present | Present |
| `ASCEND_ENABLE_LIVE_CHECKOUT` | **Not set** | **Correct for pre-launch** — keeps Live checkout disabled (`503`) |
| `STRIPE_USE_TEST_MODE` | **Not set** | Unset |
| `CREDENTIALS_ENCRYPTION_KEY` | **Not set** | **Blocker for Integrations** — Marketplace connect flows safely fail closed (`503`) until set |
| Provider OAuth / Plaid secrets | **Not set** | None configured in Vercel Production |

### Resend Domain & Controlled Email Delivery
- **Resend Domain Check (`GET https://api.resend.com/domains`):** `ascenddistributions.com` is **`verified`** (`region=us-east-1`).
- **Controlled Email Delivery Test:** Sent one controlled test email from `noreply@ascenddistributions.com` to Resend's official sink address `delivered@resend.dev` (zero external recipients, zero DB changes) → **`HTTP 200`** (`id: 01a26108-7cdd-7242-9a89-09b274a4710e`).

### Supabase Auth Configuration (Directly Inspected in Supabase Dashboard)
- **Site URL:** **`http://localhost:3000`** — **FAIL (P0 BLOCKER)**. Must be updated to `https://ascenddistributions.com`.
- **Redirect URLs:** **None configured (`No Redirect URLs`)** — **FAIL (P0 BLOCKER)**. Must allowlist `https://ascenddistributions.com/**` and `https://www.ascenddistributions.com/**`.
- **Auth Public Settings (`/auth/v1/settings`):** `disable_signup: false`, `mailer_autoconfirm: false`, `external.email: true`.
- **Code Fixes Applied:**
  - `/forgot-password` now passes `redirectTo: ${window.location.origin}/auth/callback?next=%2Freset-password` so PKCE recovery codes are exchanged into a valid session before `/reset-password`.
  - `/auth/callback` now sanitizes `next` via `sanitizeAuthNextPath()` to block open redirects (`//evil.com`, absolute URLs, backslashes, CRLF).

---

## 3. Phase 2 — Stripe Live Readiness Audit (Read-Only)

Inspected directly via read-only Stripe Live API calls (`products.list`, `prices.list`, `webhookEndpoints.list`, `billingPortal.configurations.list`) — zero charges, zero mutations, zero checkout activations:

| Check | Live Stripe State | Status |
|---|---|---|
| **Active Live Products (2)** | `prod_UjLFnK3WSpMDSF` (*Ascend Distributions — Standard*, `ascend_plan=standard`) and `prod_UjLFX1tEiHRS6v` (*Ascend Distributions — Pro*, `ascend_plan=pro`) | **PASS** (Minor UX note: product names still say `"Ascend Distributions — Standard/Pro"` while UI says `"ASCEND Pro/Business"` — consider renaming in Stripe before Live launch so customer receipts match UI) |
| **Active Live Prices (4)** | `STRIPE_PRICE_STANDARD_MONTHLY` (`price_1TjsZ2JgqzkVz9s9UQy4qzoG` = **$5 USD/mo**), `STRIPE_PRICE_STANDARD_YEARLY` (`price_1TjsZ3JgqzkVz9s9pE2KyHL8` = **$20 USD/yr**), `STRIPE_PRICE_PRO_MONTHLY` (`price_1TjsZ3JgqzkVz9s9aY4tLUuU` = **$10 USD/mo**), `STRIPE_PRICE_PRO_YEARLY` (`price_1TjsZ4JgqzkVz9s93lBdWWB7` = **$70 USD/yr**) | **PASS** — All 4 active Live prices match intended plans |
| **Live Webhook Endpoint** | `https://ascenddistributions.com/api/stripe/webhook` (`status: enabled`) | **PASS** |
| **Required Webhook Events** | `checkout.session.completed`, `invoice.paid`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed` | **PASS** — All 5 required events enabled |
| **Webhook Signing Secret** | `STRIPE_WEBHOOK_SECRET` present in Vercel Production | **PASS** (confirm value matches the Live endpoint's signing secret before launch) |
| **Live Customer Portal** | **`0` configurations found** (`billingPortal.configurations.list` returned empty) | **FAIL (P0 BLOCKER)** — Must create and activate a default Live Customer Portal configuration in Stripe Dashboard |
| **Checkout/Subscribe Disabled** | Live `POST /api/stripe/checkout` → `503`; `POST /api/stripe/subscribe` → `503`; `ASCEND_ENABLE_LIVE_CHECKOUT` unset | **PASS** |
| **Test vs Live Isolation** | `getStripeMode()` isolates `sk_test_`/`pk_test_` when `STRIPE_USE_TEST_MODE=true` (unit tested); Vercel Production has Live keys only without test mixing | **PASS** |

### Precise Remaining Stripe Requirements (Before Enabling Live Billing)
1. Create & activate the **Stripe Live Customer Portal** default configuration (enable payment method updates, invoice history, and subscription cancellation).
2. Confirm Vercel Production `STRIPE_WEBHOOK_SECRET` matches the Live webhook endpoint (`https://ascenddistributions.com/api/stripe/webhook`).
3. Confirm Vercel Production `NEXT_PUBLIC_APP_URL=https://ascenddistributions.com` (used as Customer Portal `return_url`).
4. Optionally rename Live Stripe products to `"ASCEND — Pro"` and `"ASCEND — Business"` so customer receipts match the UI.
5. Only when approved: set `ASCEND_ENABLE_LIVE_CHECKOUT=true` in Vercel Production, redeploy, and run one controlled checkout → cancel/refund smoke test.

---

## 4. Phase 3 — Integration Marketplace Readiness

### Production Encryption Readiness
- **`CREDENTIALS_ENCRYPTION_KEY` in Vercel Production:** **NOT SET** (verified in Vercel Environment Variables).
- Because it is unset, all marketplace connect APIs safely fail closed (`503`) and cannot store unencrypted credentials.
- **Verified Security Controls (Code + Automated Tests):**
  - AES-256-GCM encryption/decryption with random 12-byte IV & auth tag (`src/lib/integrations/credentials.test.ts` — 4 tests passing).
  - Secrets never returned by `GET /api/integrations` or written to `audit_logs` / `platform_events`.
  - Disconnect endpoint (`/api/integrations/[id]/disconnect`) attempts provider revocation and wipes `credentials_encrypted`.
  - OAuth state is hashed, single-use, 10-minute TTL in `integration_oauth_states` (`src/lib/integrations/oauth-state.test.ts` — 2 tests passing).
  - Provider errors are caught, stored in `last_error`, and never mark an integration as `connected`.
  - Live production `GET /api/integrations` verified returning 13 providers with **`0` connected**.

### All 13 Providers — Readiness Matrix

| Provider | Implementation Status | Ready for Production Auth Once `CREDENTIALS_ENCRYPTION_KEY` Is Set? | Additional Production Env Required |
|---|---|---|---|
| **Stripe** | Implemented & tested (Test Mode) | API-key path: **Yes** · OAuth Connect: Needs `STRIPE_CONNECT_CLIENT_ID` | `STRIPE_CONNECT_CLIENT_ID` (OAuth only) |
| **Plaid** | Implemented & tested (Sandbox) | **No** (needs Plaid prod/sandbox keys in Vercel) | `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV` |
| **PayPal** | Implemented, awaiting credentials | Org REST creds at connect: **Yes** | Optional `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_API_BASE` |
| **Shopify** | Implemented, awaiting credentials | Store Admin token path: **Yes** · OAuth: Needs app keys | `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET` (OAuth only) |
| **WooCommerce** | Implemented, awaiting credentials | **Yes** (org supplies store URL + REST keys at connect) | None |
| **GitHub** | Implemented, awaiting credentials | PAT path: **Yes** · OAuth: Needs app keys | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` (OAuth only) |
| **Vercel** | Implemented, awaiting credentials | PAT path: **Yes** · OAuth: Needs app keys | `VERCEL_CLIENT_ID`, `VERCEL_CLIENT_SECRET` (OAuth only) |
| **Supabase** | Implemented, awaiting credentials | **Yes** (org supplies management token or project URL+key) | None |
| **OpenAI** | Implemented, awaiting credentials | **Yes** (org supplies API key at connect) | None |
| **Anthropic** | Implemented, awaiting credentials | **Yes** (org supplies API key at connect) | None |
| **QuickBooks** | Implemented, awaiting credentials | **No** (OAuth only) | `QUICKBOOKS_CLIENT_ID`, `QUICKBOOKS_CLIENT_SECRET` |
| **Google Workspace** | Implemented, awaiting credentials | **No** (OAuth only) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| **Notion** | Implemented, awaiting credentials | Internal secret path: **Yes** · OAuth: Needs app keys | `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET` (OAuth only) |

**Currently connected in production:** None (0).

---

## 5. Phase 4 — Complete Customer Launch Checklist

| Item | Status | Notes / Gap |
|---|---|---|
| **Contact form & email delivery** | **Ready** | `/contact` (`HTTP 200`), rate-limited, fail-closed `503` if unconfigured; Resend domain `ascenddistributions.com` verified + controlled send `HTTP 200` |
| **Password recovery** | **Blocked (Supabase)** | Code PKCE callback fixed (`/auth/callback?next=%2Freset-password`), **blocked until Supabase Site URL & Redirect URLs are updated from `localhost:3000`** |
| **Onboarding** | **Ready** | `/dashboard/onboarding` + `POST /api/onboarding/complete` verified live (`200`) |
| **Organization creation** | **Ready** | Auto-bootstrap + `GET/POST /api/organizations` + cross-org `403`/`404` isolation verified live |
| **Business management** | **Ready** | Create, edit (`PATCH`), persistence, and delete (`DELETE`) verified live on `/dashboard/businesses` |
| **Revenue & expense tracking** | **Ready** | `POST /api/transactions`, `/dashboard`, `/revenue`, `/expenses`, `/profit-loss` reflect real DB records (verified `$1,200` / `$350` / `$850` net) |
| **Reports & CSV exports** | **Ready** | `/dashboard/reports` renders real YTD metrics; CSV export sanitized against formula injection |
| **Subscription management** | **Blocked (Stripe Portal + Opt-in)** | Safe `503` gates active; needs Live Customer Portal config + approved `ASCEND_ENABLE_LIVE_CHECKOUT=true` |
| **Team permissions** | **Ready** | Role checks (`owner`, `administrator`, `manager`, `viewer`) + Starter plan `403` gate verified live |
| **Mobile usability** | **Ready** | Verified responsive homepage (`390×844`) and mobile navigation |
| **Privacy Policy & Terms of Service** | **Missing (P0 Blocker)** | `/privacy` (`404`) and `/terms` (`404`) do not exist yet — requires real legal documents (intentionally not fabricated) |
| **Support contact information** | **Partial (P1 Gap)** | `/contact` form exists, but `support@ascenddistributions.com` is not displayed publicly on `/contact` or in the footer |

---

## 6. Database Migration Status (006–013)

Read-only audit of production Supabase (`xmlkztmaiiuqbfksunwb.supabase.co`) confirmed **all migrations `006`–`013` are already applied** and **all 37 public tables have `rowsecurity = true`**. `supabase_migrations.schema_migrations` has `0` rows because migrations were applied via direct SQL — do not re-run `001`–`013`. Always take a Supabase backup before any future migration (`014+`).

---

## 7. Exact Actions Requiring Your Approval

No production secrets, billing modes, DNS records, Supabase settings, or QA accounts were altered without approval:

1. **P0 — Update Supabase Auth URL Configuration (Supabase Dashboard → Authentication → URL Configuration):**
   - Set **Site URL** from `http://localhost:3000` → `https://ascenddistributions.com`
   - Add **Redirect URLs**: `https://ascenddistributions.com/**` and `https://www.ascenddistributions.com/**`
2. **P0 — Configure Stripe Live Customer Portal:**
   - Stripe Dashboard (Live Mode) → Settings → Billing → Customer Portal → activate default configuration (allow payment method updates, invoice history, cancellation).
   - Optionally rename Live products to `"ASCEND — Pro"` / `"ASCEND — Business"`.
3. **P0 — Publish Legal Pages:**
   - Provide approved **Privacy Policy** (`/privacy`) and **Terms of Service** (`/terms`) copy so we can publish both pages and link them in the footer and signup/pricing pages.
4. **P1 — Verify/Set Vercel Production Environment Variables:**
   - Confirm `NEXT_PUBLIC_APP_URL=https://ascenddistributions.com` and update `RESEND_FROM_EMAIL` display name to `ASCEND <noreply@ascenddistributions.com>`.
   - Add `CREDENTIALS_ENCRYPTION_KEY` (32+ byte random key) when ready to enable Integrations Marketplace (plus any provider OAuth/Plaid keys you want active).
   - Only after P0 items 1–3 are complete: set `ASCEND_ENABLE_LIVE_CHECKOUT=true` and authorize one controlled live-card checkout → cancel/refund smoke test.
5. **P2 — Optional:** Approve cleanup of disposable `qa-*@example.com` validation accounts, add `support@ascenddistributions.com` visibly on `/contact` & footer, and optionally apply Vercel's recommended DNS update.
