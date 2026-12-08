-- =============================================================================
-- 008 — Invite-aware signup (skip personal org when pending invites exist)
-- Does NOT delete existing organizations or memberships.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_display_name TEXT;
  v_org_id UUID;
  v_pending_count INTEGER := 0;
  v_invite RECORD;
BEGIN
  v_display_name := COALESCE(
    NEW.raw_user_meta_data->>'display_name',
    NEW.raw_user_meta_data->>'artist_name',
    split_part(NEW.email, '@', 1)
  );

  INSERT INTO public.users (id, email, role)
  VALUES (NEW.id, NEW.email, COALESCE((NEW.raw_user_meta_data->>'role')::user_role, 'artist'))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (user_id, display_name)
  VALUES (NEW.id, v_display_name)
  ON CONFLICT (user_id) DO NOTHING;

  -- Legacy compatibility: keep artists row if table still exists
  BEGIN
    INSERT INTO public.artists (user_id, artist_name)
    VALUES (NEW.id, v_display_name)
    ON CONFLICT (user_id) DO NOTHING;
  EXCEPTION WHEN undefined_table THEN
    NULL;
  END;

  INSERT INTO public.subscriptions (user_id, plan, status)
  VALUES (NEW.id, 'free', 'active')
  ON CONFLICT (user_id) DO NOTHING;

  -- Count valid pending invitations for this email
  SELECT COUNT(*) INTO v_pending_count
  FROM public.organization_invitations i
  WHERE lower(i.email) = lower(NEW.email)
    AND i.accepted_at IS NULL
    AND i.revoked_at IS NULL
    AND i.expires_at > NOW();

  IF v_pending_count > 0 THEN
    -- Accept every valid pending invite without creating a personal org
    FOR v_invite IN
      SELECT id, organization_id, role, email, created_at
      FROM public.organization_invitations
      WHERE lower(email) = lower(NEW.email)
        AND accepted_at IS NULL
        AND revoked_at IS NULL
        AND expires_at > NOW()
      ORDER BY created_at ASC
    LOOP
      INSERT INTO public.organization_members (
        organization_id, user_id, role, invited_email, invited_at, accepted_at
      )
      VALUES (
        v_invite.organization_id,
        NEW.id,
        v_invite.role,
        v_invite.email,
        v_invite.created_at,
        NOW()
      )
      ON CONFLICT (organization_id, user_id) DO NOTHING;

      UPDATE public.organization_invitations
      SET accepted_at = NOW(), updated_at = NOW()
      WHERE id = v_invite.id
        AND accepted_at IS NULL
        AND revoked_at IS NULL;
    END LOOP;
  ELSE
    -- No pending invites: create personal organization as owner
    INSERT INTO public.organizations (name, slug, created_by, billing_email)
    VALUES (
      v_display_name || '''s Organization',
      lower(regexp_replace(v_display_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(NEW.id::text, 1, 8),
      NEW.id,
      NEW.email
    )
    RETURNING id INTO v_org_id;

    INSERT INTO public.organization_members (organization_id, user_id, role, accepted_at)
    VALUES (v_org_id, NEW.id, 'owner', NOW())
    ON CONFLICT (organization_id, user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.handle_new_user() IS
  'Creates profile/subscription; accepts pending org invites or creates a personal org when none exist.';
