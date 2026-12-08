-- ASCEND security: invitations + shared rate-limit store
-- Non-destructive: creates new tables/functions only.

CREATE TABLE IF NOT EXISTS public.organization_invitations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role organization_role NOT NULL DEFAULT 'viewer',
  token_hash TEXT NOT NULL UNIQUE,
  invited_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_org_invites_org ON public.organization_invitations(organization_id);
CREATE INDEX IF NOT EXISTS idx_org_invites_email ON public.organization_invitations(lower(email));
CREATE INDEX IF NOT EXISTS idx_org_invites_token ON public.organization_invitations(token_hash);

CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  hit_count INTEGER NOT NULL DEFAULT 0,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Atomic distributed rate limit check (Postgres shared store)
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key TEXT,
  p_limit INTEGER,
  p_window_seconds INTEGER
)
RETURNS TABLE(allowed BOOLEAN, remaining INTEGER, reset_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_window_start TIMESTAMPTZ;
  v_count INTEGER;
BEGIN
  INSERT INTO public.rate_limit_buckets (bucket_key, hit_count, window_start, updated_at)
  VALUES (p_key, 0, v_now, v_now)
  ON CONFLICT (bucket_key) DO NOTHING;

  SELECT window_start, hit_count
  INTO v_window_start, v_count
  FROM public.rate_limit_buckets
  WHERE bucket_key = p_key
  FOR UPDATE;

  IF v_window_start + make_interval(secs => p_window_seconds) <= v_now THEN
    v_window_start := v_now;
    v_count := 0;
  END IF;

  IF v_count >= p_limit THEN
    UPDATE public.rate_limit_buckets
    SET updated_at = v_now
    WHERE bucket_key = p_key;

    RETURN QUERY SELECT
      false,
      0,
      v_window_start + make_interval(secs => p_window_seconds);
    RETURN;
  END IF;

  v_count := v_count + 1;

  UPDATE public.rate_limit_buckets
  SET hit_count = v_count,
      window_start = v_window_start,
      updated_at = v_now
  WHERE bucket_key = p_key;

  RETURN QUERY SELECT
    true,
    GREATEST(p_limit - v_count, 0),
    v_window_start + make_interval(secs => p_window_seconds);
END;
$$;

ALTER TABLE public.organization_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can view invites" ON public.organization_invitations;
CREATE POLICY "Org members can view invites"
  ON public.organization_invitations FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_admin());

DROP POLICY IF EXISTS "Org admins manage invites" ON public.organization_invitations;
CREATE POLICY "Org admins manage invites"
  ON public.organization_invitations FOR ALL TO authenticated
  USING (public.org_role(organization_id) IN ('owner', 'administrator') OR public.is_admin())
  WITH CHECK (public.org_role(organization_id) IN ('owner', 'administrator') OR public.is_admin());

-- Rate limit buckets are service-role only (no direct client access)
DROP POLICY IF EXISTS "No direct client access to rate limits" ON public.rate_limit_buckets;
CREATE POLICY "No direct client access to rate limits"
  ON public.rate_limit_buckets FOR ALL TO authenticated
  USING (false)
  WITH CHECK (false);

GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) TO authenticated;
