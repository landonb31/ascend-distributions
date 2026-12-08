-- =============================================================================
-- ASCEND — Integration OAuth state + sync lock + transaction idempotency
-- Additive only. Safe to re-run.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.integration_oauth_states (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  state_token TEXT NOT NULL UNIQUE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  redirect_uri TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_integration_oauth_states_org
  ON public.integration_oauth_states(organization_id);

CREATE INDEX IF NOT EXISTS idx_integration_oauth_states_expires
  ON public.integration_oauth_states(expires_at)
  WHERE consumed_at IS NULL;

ALTER TABLE public.integration_oauth_states ENABLE ROW LEVEL SECURITY;

-- Service role manages OAuth state; no direct client access.
DROP POLICY IF EXISTS "No direct oauth state access" ON public.integration_oauth_states;

ALTER TABLE public.integration_connections
  ADD COLUMN IF NOT EXISTS sync_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS account_label TEXT,
  ADD COLUMN IF NOT EXISTS auth_mode TEXT;

ALTER TABLE public.integration_connections
  DROP CONSTRAINT IF EXISTS integration_connections_auth_mode_check;

ALTER TABLE public.integration_connections
  ADD CONSTRAINT integration_connections_auth_mode_check
  CHECK (auth_mode IS NULL OR auth_mode IN ('oauth2', 'api_key'));

-- Prevent duplicate imported rows for the same external provider record
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_org_integration_external
  ON public.transactions (organization_id, external_id)
  WHERE external_id IS NOT NULL AND source = 'integration';

-- Mark catalog providers implemented now that adapters exist
UPDATE public.integration_providers
SET is_implemented = true
WHERE id IN (
  'stripe', 'paypal', 'plaid', 'quickbooks', 'shopify', 'woocommerce',
  'github', 'vercel', 'supabase', 'openai', 'anthropic', 'google_workspace', 'notion'
);
