# ASCEND — Customer Platform Readiness Report

**Product:** ASCEND (ASCEND Systems LLC)  
**Production URL:** https://ascenddistributions.com  
**Vercel Project:** `ascend-distributions` (`landonb31` Hobby)  
**Git Repository:** `landonb31/ascend-distributions` (`main`)  
**Supabase Project (Production & Verified):** `xmlkztmaiiuqbfksunwb.supabase.co`  
**Validated:** 2026-12-10  
**Stripe Live Mode:** Disabled (explicit opt-in required via `ASCEND_ENABLE_LIVE_CHECKOUT=true`)  
**Production DB Migrations Applied in This Pass:** None (all 006–013 already present; zero schema mutations executed)

---

## 1. Executive Summary

ASCEND's public website and core multi-tenant customer platform are live at **https://ascenddistributions.com** and passed live end-to-end verification using fresh isolated QA customer accounts.

During validation, four real customer-facing and security/reliability gaps were found and fixed in code:
1. **Billing API safety bypass (Critical):** `POST /api/stripe/checkout` and `POST /api/stripe/subscribe` did not check `isCustomerPaidCheckoutEnabled()`, and `/dashboard/settings` rendered `CheckoutButton` unconditionally. Both APIs and the Settings UI now fail closed (`503`) unless `ASCEND_ENABLE_LIVE_CHECKOUT=true` is explicitly configured.
2. **Missing business editing & deletion (High):** Customers could create businesses but had no `PATCH`/`DELETE /api/businesses/[id]` endpoint or UI controls. Full org-scoped edit and delete API + UI were implemented and verified live.
3. **Malformed UUID 500 error in tenant check (Medium):** `assertResourceInOrg()` threw an unhandled Postgres UUID cast error (`500`) on non-UUID resource IDs. It now validates UUID syntax before querying and returns `404` safely.
4. **CSV formula injection risk (Medium):** Report exports now sanitize leading formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) and properly escape commas/quotes/newlines.

---

## 2. Features Tested & Live Production Results

Tested directly against **https://ascenddistributions.com** using fresh QA accounts (`Account A` and `Account B`):

| Area | Verification Performed | Live Result |
|---|---|---|
| **Public Website** | `/`, `/features`, `/pricing`, `/about`, `/faq`, `/contact`, `/login`, `/register`, `/forgot-password` | **PASS** — All return `HTTP/2 200`; valid TLS cert (`CN=ascenddistributions.com`, valid through Jan 16, 2027) |
| **Auth & Session Gates** | Unauthenticated `/dashboard` → `307 /login?redirect=%2Fdashboard`; `/admin` → `307`; `/api/businesses` → `401`; Supabase login + session persistence | **PASS** |
| **Admin Isolation** | Non-admin customer accessing `/admin` → `307 /dashboard` | **PASS** |
| **All 17 Dashboard Pages** | `/dashboard`, `/businesses`, `/transactions`, `/revenue`, `/expenses`, `/profit-loss`, `/reports`, `/agents`, `/software`, `/integrations`, `/team`, `/organization`, `/profile`, `/subscription`, `/settings`, `/security`, `/onboarding` | **PASS** — All `HTTP 200` |
| **Organizations & Onboarding** | `GET /api/organizations` auto-bootstrapped org; `POST /api/onboarding/complete` persisted goals | **PASS** |
| **Business CRUD + Persistence** | `POST /api/businesses` → `PATCH /api/businesses/[id]` → `GET /api/businesses` (verified persisted edit) → `DELETE /api/businesses/[id]` | **PASS** |
| **Transactions & Financial Metrics** | Created `$1,200` income & `$350` expense via `POST /api/transactions`; verified `/dashboard` and `/dashboard/reports` rendered real DB totals (`$1,200`, `$350`, `$850` net) | **PASS** |
| **CSV Export** | Sanitized CSV builder (`src/lib/finance/csv.ts`) tested with formula injection & quoting unit tests | **PASS** |
| **AI Agents & Software** | `POST /api/agents` & `POST /api/software` returned `200`; edit/delete API routes exist (`PATCH`/`DELETE`) | **PASS** (Note: UI edit/delete buttons on Agents/Software/Transactions pages are backlog; create + list + APIs work) |
| **Integrations Marketplace** | `GET /api/integrations` returned 13 providers, **0** fake connected statuses | **PASS** |
| **Team Invitations & Plan Gates** | `POST /api/team/invite` on Free/Starter plan returned `403` (*"Your plan does not include team invitations. Upgrade to invite members."*) | **PASS** (Expected entitlement enforcement) |
| **Subscription & Billing Safety** | `POST /api/stripe/checkout` → `503`; `POST /api/stripe/subscribe` → `503`; `/pricing` & `/dashboard/settings` show paid checkout disabled | **PASS** |
| **Account Profile & Notifications** | `PATCH /api/profile` (`200`, persisted display name); `GET /api/account/notifications` (`200`) | **PASS** |
| **Cross-Organization Isolation** | Account B passing Account A's `x-organization-id` → `403`; Account B calling `PATCH /api/businesses/[A]`, `DELETE /api/transactions/[A]`, `DELETE /api/agents/[A]` → `404` | **PASS** |
| **Mobile Responsiveness** | Verified mobile viewport (`390×844`) homepage layout & responsive navigation | **PASS** |

*Not live-tested (intentionally skipped per rules):* real Stripe Live Mode card charging, live third-party OAuth/bank connections, and end-to-end Resend email delivery to an external inbox (depends on production `RESEND_FROM_EMAIL` / domain verification).

---

## 3. Broken Features & Fixes Shipped

| Severity | Finding | Fix Applied | Regression Test |
|---|---|---|---|
| **Critical** | `POST /api/stripe/checkout` and `POST /api/stripe/subscribe` did not check `isCustomerPaidCheckoutEnabled()`, allowing direct API calls to create Live Stripe PaymentIntents while live keys exist in Vercel env | Added `isCustomerPaidCheckoutEnabled()` guard returning `503` in both API routes | `src/lib/stripe/config.test.ts` + live `503` verification |
| **High** | `/dashboard/settings` (`SettingsPanel`) rendered `CheckoutButton` unconditionally (including on the `free` plan) | Passed `paidCheckoutEnabled` from server page; replaced checkout CTA with `/contact` when disabled and omitted CTA for `free` | Verified in production build |
| **High** | No business editing or deletion (`PATCH`/`DELETE /api/businesses/[id]` and UI controls missing) | Added `src/app/api/businesses/[id]/route.ts` (org-scoped, role-gated, rate-limited) and `src/components/ascend/business-card.tsx` | `src/lib/security/tenant-isolation.test.ts` + live CRUD E2E |
| **Medium** | `assertResourceInOrg()` threw `500` on non-UUID resource IDs | Added strict UUID regex check before querying Supabase; returns `false` (`404`) | `src/lib/security/tenant-isolation.test.ts` |
| **Medium** | CSV export in `ReportsExportButton` did not neutralize spreadsheet formula prefixes | Added `src/lib/finance/csv.ts` (`escapeCsvCell`, `buildFinancialReportCsv`) | `src/lib/finance/csv.test.ts` |
| **Low** | `/about` returned `404` | Added `src/app/(public)/about/page.tsx` and linked in `NAV_LINKS` | Live `HTTP 200` verified |

---

## 4. Security & Reliability Findings

### Verified Controls
- **RLS Enabled Everywhere:** All **37** tables in `public` schema have `rowsecurity = true`. Internal tables (`stripe_webhook_events`, `integration_oauth_states`, `integration_webhook_events`) have RLS enabled with zero client policies (service-role only).
- **Tenant Isolation:** Verified live across two separate customer accounts — foreign `x-organization-id` headers return `403`, and direct foreign resource mutations return `404`.
- **Security Headers (Verified on `https://ascenddistributions.com`):**
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
  - `Content-Security-Policy` configured
  - `X-Frame-Options: DENY`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- **Stripe Webhook Idempotency:** Implemented via `stripe_webhook_events` table and signature verification in `src/app/api/stripe/webhook/route.ts`.
- **Rate Limiting:** Database-backed (`check_rate_limit` / `rate_limit_buckets`) applied to auth, org APIs, integrations, contact, and billing routes.

### Remaining Security / Operational Gaps
1. **Production Environment Variables (Vercel):**
   - `CREDENTIALS_ENCRYPTION_KEY` is **not set** in Vercel Production (keeps marketplace credential storage safely disabled until set).
   - `NEXT_PUBLIC_APP_URL` should be verified in Vercel Production as `https://ascenddistributions.com` (fallback in `/api/stripe/portal` is `http://localhost:3000`).
   - `RESEND_FROM_EMAIL` and `CONTACT_EMAIL` should be confirmed in Vercel Production with a verified Resend sending domain (`ascenddistributions.com`).
   - Live Stripe keys (`STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, price IDs) are present in Vercel Production; keep `ASCEND_ENABLE_LIVE_CHECKOUT` unset until Live billing checklist is approved.
2. **CSP Hardening (Low/Medium):** Current CSP allows `'unsafe-inline'` and `'unsafe-eval'` for Next.js/Stripe compatibility; tighten with nonces post-launch.
3. **Observability (Medium):** `platform_events` table logs internal events, but no external APM/error tracker (e.g., Sentry) is connected yet.
4. **Legacy Music Routes (Low):** Legacy route files (`releases`, `payouts`, `royalties`, `upload`, `community`, `analytics`) still exist in `src/app/(dashboard)/` though removed from navigation.

---

## 5. Database & Migration Status (006–013)

Read-only schema audit against production Supabase (`xmlkztmaiiuqbfksunwb.supabase.co`) confirmed **all migrations 006 through 013 are already applied**:

| Migration | Key Objects Verified in Production DB | Status |
|---|---|---|
| `006_ascend_platform.sql` | `organizations`, `organization_members`, `businesses`, `ai_agents`, `software_applications`, `transactions`, `integration_providers`, `integration_connections`, `audit_logs`, `is_org_member()`, `org_role()` | **Applied** |
| `007_security_invites_ratelimit.sql` | `organization_invitations`, `rate_limit_buckets`, `check_rate_limit()` | **Applied** |
| `008_invite_aware_signup.sql` | `handle_new_user()` includes `organization_invitations` logic | **Applied** |
| `009_saas_ops_platform.sql` | `account_requests`, `notification_preferences`, `platform_events` | **Applied** |
| `010_launch_control.sql` | `data_export_artifacts`, `platform_admin_audit`, `promote_platform_admin()` | **Applied** |
| `011_stripe_webhook_idempotency.sql` | `stripe_webhook_events` (RLS on, 0 client policies) | **Applied** |
| `012_integration_oauth_sync.sql` | `integration_oauth_states`, `integration_connections` sync/health/error columns | **Applied** |
| `013_plaid_bank_sync.sql` | `integration_linked_accounts`, `integration_webhook_events`, `transactions.external_id` / `integration_connection_id` | **Applied** |

**Important Note:** `supabase_migrations.schema_migrations` has `0` rows (migrations were applied directly via SQL rather than `supabase db push`). **Do not re-run 001–013 blindly.**

### Safe Production Migration Plan (For Any Future Schema Changes)
1. **Backup first:** Take an on-demand Supabase database backup / point-in-time snapshot before any DDL change.
2. **Baseline migration history (optional, requires approval):** Record `001`–`013` in `supabase_migrations.schema_migrations` without re-executing DDL.
3. **Dry-run:** Test any new migration (`014+`) on a staging branch/clone first.
4. **Rollback:** Every future migration must include an explicit down-script (e.g., `DROP TABLE IF EXISTS` / `ALTER TABLE DROP COLUMN` only for newly added objects; never destructive drops on customer tables without backup verification).

---

## 6. Integration Marketplace Readiness

No production provider connections are currently active (`0` connected). Because `CREDENTIALS_ENCRYPTION_KEY` is not yet set in Vercel Production, connect flows safely fail closed (`503`).

| Provider | Status Classification | Production Credentials / Action Required |
|---|---|---|
| **Stripe** | **Implemented and tested** (Test Mode API-key connect/sync/disconnect verified locally) | Set `CREDENTIALS_ENCRYPTION_KEY` in Vercel; optional `STRIPE_CONNECT_CLIENT_ID` for OAuth |
| **Plaid** | **Implemented and tested** (Sandbox connect/sync 50 txns/disconnect verified locally) | Set `CREDENTIALS_ENCRYPTION_KEY`, `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV` in Vercel |
| **PayPal** | **Implemented, awaiting credentials** (3 unit tests passed) | Set `CREDENTIALS_ENCRYPTION_KEY`; supply PayPal REST client ID/secret |
| **Shopify** | **Implemented, awaiting credentials** (HMAC + domain unit tests passed) | Set `CREDENTIALS_ENCRYPTION_KEY`; optional `SHOPIFY_API_KEY` + `SHOPIFY_API_SECRET` for OAuth (or store Admin token at connect) |
| **WooCommerce** | **Implemented, awaiting credentials** (unit tests passed) | Set `CREDENTIALS_ENCRYPTION_KEY`; store URL + REST keys supplied per org at connect |
| **GitHub** | **Implemented, awaiting credentials** (unit tests passed) | Set `CREDENTIALS_ENCRYPTION_KEY`; PAT at connect or `GITHUB_CLIENT_ID`/`SECRET` for OAuth |
| **Vercel** | **Implemented, awaiting credentials** (unit tests passed) | Set `CREDENTIALS_ENCRYPTION_KEY`; PAT at connect or `VERCEL_CLIENT_ID`/`SECRET` for OAuth |
| **Supabase** | **Implemented, awaiting credentials** (unit tests passed) | Set `CREDENTIALS_ENCRYPTION_KEY`; user management token or project URL+key at connect |
| **OpenAI** | **Implemented, awaiting credentials** (unit tests passed) | Set `CREDENTIALS_ENCRYPTION_KEY`; org API key at connect |
| **Anthropic** | **Implemented, awaiting credentials** (unit tests passed) | Set `CREDENTIALS_ENCRYPTION_KEY`; org API key at connect |
| **QuickBooks** | **Implemented, awaiting credentials** (unit tests passed) | Set `CREDENTIALS_ENCRYPTION_KEY`, `QUICKBOOKS_CLIENT_ID`, `QUICKBOOKS_CLIENT_SECRET` |
| **Google Workspace** | **Implemented, awaiting credentials** (unit tests passed) | Set `CREDENTIALS_ENCRYPTION_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| **Notion** | **Implemented, awaiting credentials** (unit tests passed) | Set `CREDENTIALS_ENCRYPTION_KEY`; internal secret at connect or `NOTION_CLIENT_ID`/`SECRET` |

**Connected and successfully authenticated in production:** None (0).  
**Not implemented:** None — all 13 catalog adapters are implemented in code, but none are live-enabled in production until `CREDENTIALS_ENCRYPTION_KEY` and provider credentials are configured.

---

## 7. Production Deployment Status

- **Production URL:** https://ascenddistributions.com (`HTTP/2 200`, SSL valid)
- **Vercel Project:** `ascend-distributions` (`landonb31` Hobby)
- **Production Branch:** `main`
- **Deployed Commits in This Validation Cycle:**
  - `f40aabd` — Public `/about` page + navigation link
  - `11a4157` — Billing API `503` safety gates, Settings UI gate, Business `PATCH`/`DELETE` API + UI, CSV injection sanitization
  - Next commit (this report + `assertResourceInOrg` UUID guard + unit test)
- **Automated Checks:** `npm test` (**23 files, 93 passed / 5 skipped**), `npx tsc --noEmit` (**0 errors**), `npm run build` (**72 routes, clean**).

---

## 8. Remaining Blockers & Exact Actions Requiring Your Approval

Nothing below was modified without your explicit approval:

1. **Stripe Live Mode Activation (Requires Approval):**
   - Verify Live Stripe products/prices (`$5`/`$20` Pro, `$10`/`$70` Business), Live webhook endpoint (`https://ascenddistributions.com/api/stripe/webhook`), and Stripe Customer Portal settings.
   - Set `ASCEND_ENABLE_LIVE_CHECKOUT=true` in Vercel Production.
   - Perform one controlled live-card checkout + immediate cancel/refund smoke test.
2. **Production Environment Variables in Vercel (Requires Approval):**
   - Set `NEXT_PUBLIC_APP_URL=https://ascenddistributions.com`
   - Set `RESEND_FROM_EMAIL` (using verified `ascenddistributions.com` sender) & `CONTACT_EMAIL`
   - Set `CREDENTIALS_ENCRYPTION_KEY` (32+ byte random key) when ready to turn on Integrations Marketplace
   - Add any third-party OAuth/Plaid production secrets you wish to enable
3. **DNS Optimization (Optional, Requires Approval):**
   - Vercel Domains flags *"DNS Change Recommended"* on `ascenddistributions.com` / `www.ascenddistributions.com` (site works today with valid SSL; update DNS records only when you approve).
4. **QA Account Cleanup (Optional, Requires Approval):**
   - Remove the 4 disposable `qa-*@example.com` test accounts created during this validation pass (skipped per *"Do not delete production records"* rule).

---

## 9. Prioritized Checklist Before Accepting Paying Customers

1. **P0 — Verify Production Email & Auth URLs:** Confirm `NEXT_PUBLIC_APP_URL=https://ascenddistributions.com`, Supabase Auth Site URL & Redirect URLs (`https://ascenddistributions.com/**`), and verified Resend sender (`RESEND_FROM_EMAIL` / `CONTACT_EMAIL`) so signup codes, password resets, and team invites reliably reach customer inboxes.
2. **P0 — Complete Live Stripe Checklist & Flip `ASCEND_ENABLE_LIVE_CHECKOUT=true`:** Confirm Live webhook delivery to `/api/stripe/webhook` with `stripe_webhook_events` idempotency, verify Customer Portal, and run one approved live checkout → cancel test.
3. **P1 — Enable `CREDENTIALS_ENCRYPTION_KEY` in Vercel Production:** Store securely in Vercel Production + backup in password manager before allowing customers to connect Stripe/Plaid/API-key integrations.
4. **P1 — Wire External Error Monitoring (Sentry or Vercel Log Drains):** Ensure production 500s and webhook failures alert immediately.
5. **P2 — Add UI Edit/Delete Controls for Transactions, AI Agents, and Software:** API endpoints (`PATCH`/`DELETE`) already exist and are org-isolated; adding UI buttons brings them to parity with Businesses.
6. **P2 — Clean Up Legacy Music Route Files & Apply Recommended Vercel DNS Update.**
