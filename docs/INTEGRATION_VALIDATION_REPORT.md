# ASCEND Integration Marketplace — Production Validation Report

Date: 2026-12-07 (updated)  
Mode: Controlled validation only. No deploy. No live customer credentials. No production billing mutation. No CAPTCHA/MFA bypass.

## Suite results

| Check | Result |
|---|---|
| `npx vitest run` | **90 passed / 3 skipped** |
| `npx tsc --noEmit` | **Pass** |
| `npm run build` | **Pass** |

## Provider classification

| Provider | Classification | Notes |
|---|---|---|
| **Stripe** | **Fully verified** (TEST) | Marketplace API-key connect → sync → disconnect |
| **Plaid** | **Fully verified** (Sandbox) | Keys in `.env.local`; live tests + marketplace connect/sync(50)/disconnect |
| **PayPal** | **Blocked** (skipped) | Operator skip; Developer login still requires password |
| **Shopify** | **Partially verified** | HMAC + shop domain check + cursor pagination; **awaiting Partner app keys / store token** |
| **WooCommerce** | **Partially verified** | Auth probe + paged sync + duplicate guards; **awaiting store URL + consumer key/secret** |
| **GitHub** | **Partially verified** | OAuth + PAT paths; paged repo metadata sync; **awaiting PAT or OAuth app** |
| **Vercel** | **Partially verified** | PAT path + OAuth authorize URL/scopes clarified; **awaiting token or OAuth app** |
| **Supabase** | **Partially verified** | Management token + project key paths; **awaiting management token** |
| **OpenAI** | **Partially verified** | Models probe (non-chat); costs API tagged `unavailable` vs `zero_reported`; **awaiting API key** |
| **Anthropic** | **Partially verified** | Models probe only (no Messages billing); `spend_status: unavailable`; **awaiting API key** |
| **QuickBooks** | **Awaiting credentials** | OAuth authorize/exchange/refresh + Purchase sync ready |
| **Google Workspace** | **Awaiting credentials** | OAuth + Drive metadata sync ready (not Admin SDK) |
| **Notion** | **Partially verified** | OAuth + internal secret paths; search metadata sync; **awaiting secret/OAuth app** |

---

## Stripe (priority 1) — FULLY VERIFIED (TEST)

Marketplace Option 3 API-key path verified earlier. Live/billing keys untouched.

---

## Plaid (primary bank) — FULLY VERIFIED (SANDBOX)

Platform Sandbox secrets present. Live suite: invalid token reject, public_token exchange + sync, revoke. Marketplace: Advanced public_token → First Platypus Bank → sync 50 ledger + 14 linked accounts → disconnect (credentials wiped). Migration `013_plaid_bank_sync.sql` applied.

---

## PayPal — BLOCKED (SKIPPED)

No sandbox Client ID/Secret handoff. Sign-in requires human password (not attempted beyond email fill).

---

## Shopify — PARTIALLY VERIFIED (PAUSED FOR CREDENTIALS)

| Dimension | Result |
|---|---|
| OAuth authorize URL | Implemented (`read_orders,read_products`) |
| HMAC on callback | **Pass (unit)** — `verifyShopifyOAuthHmac` + timing-safe compare |
| Shop domain allowlist | **Pass (unit)** — `*.myshopify.com` only |
| Order/refund sync | Implemented with Admin API cursor pagination + duplicate IDs |
| Live OAuth / Admin token | **Paused** — `SHOPIFY_API_KEY` / `SHOPIFY_API_SECRET` / shop Admin token missing |

### Credentials required (exact)

1. [Shopify Partners](https://partners.shopify.com) → Apps → Create app (or existing)  
2. **API key** → `SHOPIFY_API_KEY`  
3. **API secret key** → `SHOPIFY_API_SECRET`  
4. Allowed redirection URL: `{APP_URL}/api/integrations/oauth/callback`  
5. For API-key marketplace path (faster): Development store **Admin API access token** (`shpat_…`) + shop domain  

**Paused here for Shopify login / key paste.**

---

## WooCommerce — PARTIALLY VERIFIED (PAUSED FOR CREDENTIALS)

| Dimension | Result |
|---|---|
| Auth | `system_status` then orders probe |
| Sync | Orders + embedded refunds; **paged** via `page` + `x-wp-totalpages`; duplicate order/refund IDs skipped |
| Live store | **Paused** — store URL + consumer key/secret missing |

### Credentials required

WooCommerce → Settings → Advanced → REST API → Add key (Read):  
`store_url`, `consumer_key` (`ck_…`), `consumer_secret` (`cs_…`) at connect time (no platform env required).

---

## GitHub — PARTIALLY VERIFIED (PAUSED FOR CREDENTIALS)

| Dimension | Result |
|---|---|
| Auth | OAuth (`read:user repo`) or PAT |
| Sync | Paged `/user/repos` metadata only; `records=0`; `billing_available: false` |
| Live | **Paused** — PAT or `GITHUB_CLIENT_ID`/`SECRET` missing |

### Credentials required

- **Fast path:** fine-grained or classic PAT with repo read → marketplace API key connect  
- **OAuth:** GitHub OAuth App → `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`, callback `{APP_URL}/api/integrations/oauth/callback`

---

## Vercel — PARTIALLY VERIFIED

OAuth authorize uses official `https://vercel.com/oauth/authorize` with `openid email profile offline_access`. Prefer PAT for metadata sync until an OAuth App is created (`VERCEL_CLIENT_ID` / `VERCEL_CLIENT_SECRET`).

---

## Supabase — PARTIALLY VERIFIED

Management API `GET /v1/projects` with account access token, or project URL + key (rejects 401/403). Needs management token for multi-project listing.

---

## OpenAI / Anthropic — PARTIALLY VERIFIED

| Provider | Auth probe | Spend handling |
|---|---|---|
| OpenAI | `GET /v1/models` only | Costs API → `spend_status: has_spend \| zero_reported`; else `unavailable` (not treated as $0) |
| Anthropic | `GET /v1/models` only (no Messages) | Always `spend_status: unavailable` until Anthropic exposes billing |

---

## QuickBooks / Google Workspace — AWAITING CREDENTIALS

| Provider | Scopes / callback | Env |
|---|---|---|
| QuickBooks | `com.intuit.quickbooks.accounting`; callback `/api/integrations/oauth/callback`; default sandbox API base | `QUICKBOOKS_CLIENT_ID`, `QUICKBOOKS_CLIENT_SECRET` |
| Google Workspace | `openid email profile` + `drive.metadata.readonly`; Drive API enabled | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |

---

## Notion — PARTIALLY VERIFIED

OAuth + internal integration secret; `/search` metadata sync. Needs `NOTION_CLIENT_*` or secret at connect.

---

## Security validation (framework)

| Control | Status |
|---|---|
| Org isolation | `requireOrgApiContext` + `assertResourceInOrg` |
| AES-256-GCM | Configured + tested |
| OAuth state hashed / single-use / TTL | Present |
| Shopify OAuth HMAC | **Implemented** |
| Rate limit / sync lock | Present |
| Credential wipe on disconnect | Stripe + Plaid UI-verified |
| Provider error redaction | Present |

---

## Fixes this pass

1. Shopify OAuth HMAC + shop domain validation (prior) + **cursor-paginated** order sync.  
2. WooCommerce **multi-page** sync with `x-wp-totalpages` + duplicate ID guards.  
3. GitHub **paged** repo listing + explicit non-billing metadata flag.  
4. OpenAI/Anthropic **spend_status** distinguishes unavailable vs zero.  
5. Vercel/QuickBooks/Google config instructions tightened to official dashboards.  

## Next action (paused)

**Shopify first:** paste Partner `SHOPIFY_API_KEY` + `SHOPIFY_API_SECRET` (and optionally a `shpat_` Admin token + shop) into `.env.local` / marketplace UI — then resume OAuth or API-key round-trip, then WooCommerce keys, then GitHub PAT. No deploy performed.
