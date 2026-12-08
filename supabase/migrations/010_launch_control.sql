-- =============================================================================
-- 010 — Launch control: admin audit, export artifacts, deletion safeguards
-- Does NOT delete customer data. Does NOT auto-promote admins.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.platform_admin_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action TEXT NOT NULL CHECK (action IN ('promote', 'demote', 'bootstrap_attempt')),
  target_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  target_email TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'bootstrap_script',
  success BOOLEAN NOT NULL DEFAULT false,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_created
  ON public.platform_admin_audit(created_at DESC);

CREATE TABLE IF NOT EXISTS public.data_export_artifacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.account_requests(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  storage_path TEXT,
  payload_bytes INTEGER,
  expires_at TIMESTAMPTZ NOT NULL,
  downloaded_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_data_export_artifacts_user
  ON public.data_export_artifacts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_export_artifacts_expires
  ON public.data_export_artifacts(expires_at);

ALTER TABLE public.account_requests
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL;

ALTER TABLE public.platform_admin_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_export_artifacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read admin audit" ON public.platform_admin_audit;
CREATE POLICY "Admins read admin audit"
  ON public.platform_admin_audit FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Users read own export artifacts" ON public.data_export_artifacts;
CREATE POLICY "Users read own export artifacts"
  ON public.data_export_artifacts FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

-- Controlled promotion helper: callable only via service role (bypasses RLS).
-- Application scripts must still gate with bootstrap secret before calling.
CREATE OR REPLACE FUNCTION public.promote_platform_admin(
  p_email TEXT,
  p_actor TEXT DEFAULT 'bootstrap_script',
  p_reason TEXT DEFAULT 'Controlled launch bootstrap'
)
RETURNS TABLE (user_id UUID, email TEXT, role TEXT, promoted BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user public.users%ROWTYPE;
BEGIN
  IF p_email IS NULL OR length(trim(p_email)) = 0 THEN
    RAISE EXCEPTION 'email required';
  END IF;

  SELECT * INTO v_user
  FROM public.users
  WHERE lower(users.email) = lower(trim(p_email))
  LIMIT 1;

  IF NOT FOUND THEN
    INSERT INTO public.platform_admin_audit(action, target_email, actor, success, reason)
    VALUES ('bootstrap_attempt', lower(trim(p_email)), p_actor, false, 'user_not_found');
    RAISE EXCEPTION 'user not found for email';
  END IF;

  IF v_user.role = 'admin' THEN
    INSERT INTO public.platform_admin_audit(action, target_user_id, target_email, actor, success, reason)
    VALUES ('promote', v_user.id, v_user.email, p_actor, true, 'already_admin');
    user_id := v_user.id;
    email := v_user.email;
    role := v_user.role;
    promoted := false;
    RETURN NEXT;
    RETURN;
  END IF;

  UPDATE public.users
  SET role = 'admin'
  WHERE id = v_user.id;

  INSERT INTO public.platform_admin_audit(action, target_user_id, target_email, actor, success, reason, metadata)
  VALUES (
    'promote',
    v_user.id,
    v_user.email,
    p_actor,
    true,
    COALESCE(p_reason, 'promoted'),
    jsonb_build_object('previous_role', v_user.role)
  );

  INSERT INTO public.platform_events(category, severity, source, message, user_id, metadata)
  VALUES (
    'auth',
    'warning',
    'promote_platform_admin',
    'Platform administrator role granted',
    v_user.id,
    jsonb_build_object('email', v_user.email, 'actor', p_actor)
  );

  user_id := v_user.id;
  email := v_user.email;
  role := 'admin';
  promoted := true;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.promote_platform_admin(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.promote_platform_admin(TEXT, TEXT, TEXT) TO service_role;
