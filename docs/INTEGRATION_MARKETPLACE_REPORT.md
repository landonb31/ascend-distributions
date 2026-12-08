# ASCEND Integration Marketplace — Implementation Report

Generated: 2026-12-07  
Scope: Phases 1–6 (architecture, 13 providers, UI, security, tests). No deploy. No production customer accounts. No live credential mutation.

## Shared framework

| Capability | Status |
|---|---|
| OAuth 2.0 (stateful) | Implemented — hashed one-time state in `integration_oauth_states`, 10-minute TTL |
| API key auth | Implemented — validated against provider before `connected` |
| AES-256-GCM credential storage | Implemented — existing `credentials.ts` |
| Token refresh | Implemented — adapters with `refreshToken` + expiry gating |
| Health checks | Implemented — `/api/integrations/[id]/health` |
| Disconnect / reconnect | Implemented — revoke best-effort + credential wipe; reconnect via connect |
| Synchronization | Implemented — sync lock, upsert by external_id |
| Error handling | Implemented — connection `last_error` + platform events |
| Audit logging | Implemented — `audit_logs` + `platform_events` (no secrets) |
| Org isolation | Implemented — `requireOrgApiContext` + resource org asserts |

Migration applied: `012_integration_oauth_sync.sql`.

## Marketplace UI

- Provider cards with search + category filters
- Connect (OAuth and/or API key forms)
- Connected only after auth succeeds
- Last synced timestamp, sync control, disconnect control
- Error + OAuth callback status banners
- Configuration instructions per provider

## Per-provider status

Legend: **Code** = adapter implemented; **Auth** = auth paths coded; **Sync** = sync coded; **Sec** = encryption + org isolation + no frontend secrets; **Tests** = automated coverage in this pass.

| # | Provider | Code | Auth | Sync | Sec | Tests | Missing credentials / blockers |
|---|---|---|---|---|---|---|---|
| 1 | Stripe | Done | OAuth Connect + API key | Charges, refunds, balances | Done | 6 unit tests passed | `CREDENTIALS_ENCRYPTION_KEY` required. `STRIPE_CONNECT_CLIENT_ID` optional for OAuth. Platform `STRIPE_SECRET_KEY_TEST` needed for Connect exchange/revoke. Live keys blocked when `STRIPE_USE_TEST_MODE=true`. |
| 2 | PayPal | Done | API key (client id/secret) | Transactions (30d) | Done | 3 unit tests passed | Org-level PayPal REST credentials at connect time. Optional `PAYPAL_CLIENT_*` / `PAYPAL_API_BASE`. |
| 3 | Plaid | Done | access_token / public_token exchange | Accounts, transactions, balances | Done | Framework coverage | **Blocker:** `PLAID_CLIENT_ID` + `PLAID_SECRET` (+ `PLAID_ENV`) required for runtime. |
| 4 | QuickBooks | Done | OAuth 2.0 + refresh | Purchases | Done | Framework coverage | **Blocker:** `QUICKBOOKS_CLIENT_ID` + `QUICKBOOKS_CLIENT_SECRET`. Callback supplies `realmId`. |
| 5 | Shopify | Done | OAuth + Admin API token | Orders + refunds | Done | Framework coverage | OAuth needs `SHOPIFY_API_KEY` + `SHOPIFY_API_SECRET`. API-key mode needs shop + token only (+ encryption). |
| 6 | WooCommerce | Done | Consumer key/secret | Orders + refunds | Done | Framework coverage | Store URL + REST keys at connect time. Encryption required. |
| 7 | GitHub | Done | OAuth + PAT | Repos / project status | Done | Framework coverage | OAuth needs `GITHUB_CLIENT_*`. PAT mode works with encryption only. |
| 8 | Vercel | Done | OAuth + token | Projects + deployments | Done | Framework coverage | OAuth needs `VERCEL_CLIENT_*`. Token mode works with encryption only. |
| 9 | Supabase | Done | Management token or project URL+key | Projects / reachability | Done | Framework coverage | Encryption + user-supplied token/project credentials. |
| 10 | OpenAI | Done | API key | Models + costs when permitted | Done | Framework coverage | Encryption + OpenAI key. Cost endpoint may be unavailable for some keys (sync still succeeds with models). |
| 11 | Anthropic | Done | API key | Models when available | Done | Framework coverage | Encryption + Anthropic key. Usage/cost API not universally available. |
| 12 | Google Workspace | Done | OAuth 2.0 + refresh | Drive metadata | Done | Framework coverage | **Blocker:** `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`. |
| 13 | Notion | Done | OAuth + internal secret | Search objects | Done | Framework coverage | OAuth needs `NOTION_CLIENT_*`. Internal secret mode works with encryption only. |

## Security checklist

- [x] Organization isolation on all connection APIs
- [x] Credentials encrypted at rest; never returned by GET `/api/integrations`
- [x] OAuth state hashed, single-use, expiry enforced
- [x] Secure token refresh when expiry present
- [x] Rate limit bucket `integrations`
- [x] Duplicate sync prevented via `sync_started_at` lock
- [x] Audit/platform logs omit secrets

## Tests executed

```
vitest run src/lib/integrations
→ 5 files, 17 tests passed
tsc --noEmit → clean
```

Live provider E2E against sandbox accounts was **not** run (no fabricated connections; missing third-party app credentials for several OAuth platforms).

## Remaining blockers (environment)

1. Set `CREDENTIALS_ENCRYPTION_KEY` (≥32 chars) to enable marketplace connect flows.
2. Provider-specific OAuth app credentials listed above for full OAuth paths.
3. Plaid always needs platform `PLAID_CLIENT_ID`/`PLAID_SECRET`.
4. Do not enable Connect/OAuth against production customer accounts for verification.

## Not done (by instruction)

- No deploy
- No production customer account usage
- No modification of live Stripe billing credentials
