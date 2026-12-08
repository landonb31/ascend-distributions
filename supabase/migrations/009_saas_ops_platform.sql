-- =============================================================================
-- 009 — Commercial SaaS ops: platform events, account requests, preferences
-- Does NOT delete customer data. Does NOT expose credentials.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.platform_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL CHECK (category IN (
    'api_error',
    'database',
    'webhook',
    'email',
    'integration_sync',
    'background_job',
    'rate_limit',
    'auth',
    'billing'
  )),
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'error', 'critical')),
  source TEXT NOT NULL,
  message TEXT NOT NULL,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_events_created ON public.platform_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_events_category ON public.platform_events(category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_events_severity ON public.platform_events(severity, created_at DESC);

CREATE TABLE IF NOT EXISTS public.account_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_type TEXT NOT NULL CHECK (request_type IN ('data_export', 'account_deletion')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'rejected', 'cancelled')),
  notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_account_requests_user ON public.account_requests(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email_product BOOLEAN NOT NULL DEFAULT true,
  email_security BOOLEAN NOT NULL DEFAULT true,
  email_billing BOOLEAN NOT NULL DEFAULT true,
  email_team BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Integration connection health fields (safe additive; last_synced_at already in 006)
ALTER TABLE public.integration_connections
  ADD COLUMN IF NOT EXISTS last_error TEXT,
  ADD COLUMN IF NOT EXISTS health_status TEXT DEFAULT 'unknown';

ALTER TABLE public.integration_connections
  DROP CONSTRAINT IF EXISTS integration_connections_health_status_check;

ALTER TABLE public.integration_connections
  ADD CONSTRAINT integration_connections_health_status_check
  CHECK (health_status IS NULL OR health_status IN ('unknown', 'healthy', 'degraded', 'error', 'disconnected'));

ALTER TABLE public.platform_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage platform events" ON public.platform_events;
CREATE POLICY "Admins manage platform events"
  ON public.platform_events FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users manage own account requests" ON public.account_requests;
CREATE POLICY "Users manage own account requests"
  ON public.account_requests FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Users manage own notification preferences" ON public.notification_preferences;
CREATE POLICY "Users manage own notification preferences"
  ON public.notification_preferences FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());
