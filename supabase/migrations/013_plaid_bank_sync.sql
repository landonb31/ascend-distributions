-- =============================================================================
-- ASCEND — Plaid bank sync support (additive)
-- Stores linked account snapshots + webhook delivery log. Safe to re-run.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.integration_linked_accounts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  connection_id UUID NOT NULL REFERENCES public.integration_connections(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL DEFAULT 'plaid',
  external_account_id TEXT NOT NULL,
  name TEXT,
  official_name TEXT,
  account_type TEXT,
  account_subtype TEXT,
  mask TEXT,
  available_balance NUMERIC(14, 2),
  current_balance NUMERIC(14, 2),
  currency TEXT NOT NULL DEFAULT 'USD',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, connection_id, external_account_id)
);

CREATE INDEX IF NOT EXISTS idx_integration_linked_accounts_org
  ON public.integration_linked_accounts(organization_id);

ALTER TABLE public.integration_linked_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can view linked accounts" ON public.integration_linked_accounts;
CREATE POLICY "Org members can view linked accounts"
  ON public.integration_linked_accounts FOR SELECT TO authenticated
  USING (
    organization_id IN (
      SELECT organization_id FROM public.organization_members WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Org managers can write linked accounts" ON public.integration_linked_accounts;
CREATE POLICY "Org managers can write linked accounts"
  ON public.integration_linked_accounts FOR ALL TO authenticated
  USING (
    organization_id IN (
      SELECT organization_id FROM public.organization_members
      WHERE user_id = auth.uid() AND role IN ('owner', 'administrator', 'manager')
    )
  )
  WITH CHECK (
    organization_id IN (
      SELECT organization_id FROM public.organization_members
      WHERE user_id = auth.uid() AND role IN ('owner', 'administrator', 'manager')
    )
  );

CREATE TABLE IF NOT EXISTS public.integration_webhook_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  provider_id TEXT NOT NULL,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  connection_id UUID REFERENCES public.integration_connections(id) ON DELETE SET NULL,
  event_type TEXT,
  event_code TEXT,
  external_item_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_integration_webhook_events_provider
  ON public.integration_webhook_events(provider_id, created_at DESC);

ALTER TABLE public.integration_webhook_events ENABLE ROW LEVEL SECURITY;

-- Service role writes webhooks; no direct client access required.
DROP POLICY IF EXISTS "No direct webhook event access" ON public.integration_webhook_events;
