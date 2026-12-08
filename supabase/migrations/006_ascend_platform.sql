-- ASCEND Platform Schema
-- ASCEND Systems LLC
-- Adds multi-tenant organizations, businesses, finances, agents, and integrations.
-- Legacy music tables are left in place (deprecated) to avoid destroying existing data.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE organization_role AS ENUM ('owner', 'administrator', 'manager', 'viewer');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE transaction_type AS ENUM ('income', 'expense');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE transaction_source AS ENUM ('manual', 'csv_import', 'integration');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE agent_status AS ENUM ('active', 'paused', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE integration_category AS ENUM (
    'financial', 'ecommerce', 'development', 'ai', 'productivity'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE connection_status AS ENUM (
    'disconnected', 'pending', 'connected', 'error', 'awaiting_configuration'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Extend subscription plans without breaking existing Stripe mappings
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'subscription_plan' AND e.enumlabel = 'starter'
  ) THEN
    ALTER TYPE subscription_plan ADD VALUE 'starter';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'subscription_plan' AND e.enumlabel = 'business'
  ) THEN
    ALTER TYPE subscription_plan ADD VALUE 'business';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'subscription_plan' AND e.enumlabel = 'enterprise'
  ) THEN
    ALTER TYPE subscription_plan ADD VALUE 'enterprise';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Organizations (tenants)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE,
  logo_url TEXT,
  billing_email TEXT,
  onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  onboarding_goals JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.organization_members (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role organization_role NOT NULL DEFAULT 'viewer',
  invited_email TEXT,
  invited_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_org_members_user ON public.organization_members(user_id);
CREATE INDEX IF NOT EXISTS idx_org_members_org ON public.organization_members(organization_id);

-- ---------------------------------------------------------------------------
-- Businesses
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.businesses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  industry TEXT,
  website TEXT,
  logo_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_businesses_org ON public.businesses(organization_id);

-- ---------------------------------------------------------------------------
-- Transactions (manual + imported; never fabricated)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_id UUID REFERENCES public.businesses(id) ON DELETE SET NULL,
  agent_id UUID,
  type transaction_type NOT NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  category TEXT,
  description TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source transaction_source NOT NULL DEFAULT 'manual',
  integration_connection_id UUID,
  external_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_org_date ON public.transactions(organization_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_business ON public.transactions(business_id);

-- ---------------------------------------------------------------------------
-- AI Agents & Software Applications
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_agents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_id UUID REFERENCES public.businesses(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  status agent_status NOT NULL DEFAULT 'active',
  provider TEXT,
  monthly_operating_cost NUMERIC(14, 2) NOT NULL DEFAULT 0,
  hosting_cost NUMERIC(14, 2) NOT NULL DEFAULT 0,
  api_spend NUMERIC(14, 2) NOT NULL DEFAULT 0,
  token_usage BIGINT NOT NULL DEFAULT 0,
  subscription_revenue NUMERIC(14, 2) NOT NULL DEFAULT 0,
  customer_revenue NUMERIC(14, 2) NOT NULL DEFAULT 0,
  is_connected BOOLEAN NOT NULL DEFAULT false,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_agents_org ON public.ai_agents(organization_id);

ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_agent_id_fkey;
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_agent_id_fkey
  FOREIGN KEY (agent_id) REFERENCES public.ai_agents(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.software_applications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_id UUID REFERENCES public.businesses(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  status agent_status NOT NULL DEFAULT 'active',
  monthly_operating_cost NUMERIC(14, 2) NOT NULL DEFAULT 0,
  hosting_cost NUMERIC(14, 2) NOT NULL DEFAULT 0,
  subscription_revenue NUMERIC(14, 2) NOT NULL DEFAULT 0,
  customer_revenue NUMERIC(14, 2) NOT NULL DEFAULT 0,
  website TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_software_apps_org ON public.software_applications(organization_id);

-- ---------------------------------------------------------------------------
-- Integrations catalog + connections
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.integration_providers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category integration_category NOT NULL,
  description TEXT NOT NULL,
  logo_key TEXT,
  auth_type TEXT NOT NULL DEFAULT 'oauth2',
  permissions_description TEXT,
  is_implemented BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.integration_connections (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL REFERENCES public.integration_providers(id) ON DELETE CASCADE,
  status connection_status NOT NULL DEFAULT 'awaiting_configuration',
  last_synced_at TIMESTAMPTZ,
  last_error TEXT,
  -- Encrypted credential blob (server-side only; never expose to client)
  credentials_encrypted TEXT,
  scopes TEXT[],
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  connected_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, provider_id)
);

CREATE INDEX IF NOT EXISTS idx_integration_connections_org
  ON public.integration_connections(organization_id);

ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_integration_connection_id_fkey;
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_integration_connection_id_fkey
  FOREIGN KEY (integration_connection_id)
  REFERENCES public.integration_connections(id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org_date ON public.audit_logs(organization_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Seed integration providers (catalog only; none claimed as live until implemented)
-- ---------------------------------------------------------------------------
INSERT INTO public.integration_providers (id, name, category, description, logo_key, auth_type, permissions_description, is_implemented)
VALUES
  ('stripe', 'Stripe', 'financial', 'Connect Stripe to sync payments, subscriptions, and payouts.', 'stripe', 'oauth2', 'Read payment and subscription data.', false),
  ('paypal', 'PayPal', 'financial', 'Import PayPal transactions and balances.', 'paypal', 'oauth2', 'Read transaction history.', false),
  ('plaid', 'Plaid', 'financial', 'Securely link bank accounts for balances and transactions.', 'plaid', 'oauth2', 'Read-only account and transaction access.', false),
  ('quickbooks', 'QuickBooks', 'financial', 'Sync accounting ledgers and expense categories.', 'quickbooks', 'oauth2', 'Read accounting data.', false),
  ('shopify', 'Shopify', 'ecommerce', 'Sync store orders, refunds, and product revenue.', 'shopify', 'oauth2', 'Read orders and products.', false),
  ('woocommerce', 'WooCommerce', 'ecommerce', 'Import WooCommerce sales and refunds.', 'woocommerce', 'api_key', 'Read orders via REST API keys.', false),
  ('vercel', 'Vercel', 'development', 'Track hosting spend and deployment activity.', 'vercel', 'api_key', 'Read project and usage data.', false),
  ('github', 'GitHub', 'development', 'Connect repositories and organization activity.', 'github', 'oauth2', 'Read repository metadata.', false),
  ('supabase', 'Supabase', 'development', 'Monitor project usage and billing where available.', 'supabase', 'api_key', 'Read project metrics.', false),
  ('openai', 'OpenAI', 'ai', 'Track API usage and spend for OpenAI models.', 'openai', 'api_key', 'Read usage and billing when available.', false),
  ('anthropic', 'Anthropic', 'ai', 'Track Claude API usage and spend.', 'anthropic', 'api_key', 'Read usage data when available.', false),
  ('google_workspace', 'Google Workspace', 'productivity', 'Connect Google Workspace for operational context.', 'google', 'oauth2', 'Read selected Workspace data.', false),
  ('notion', 'Notion', 'productivity', 'Link Notion workspaces for operational docs.', 'notion', 'oauth2', 'Read selected pages and databases.', false)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  description = EXCLUDED.description,
  permissions_description = EXCLUDED.permissions_description,
  is_implemented = EXCLUDED.is_implemented;

-- ---------------------------------------------------------------------------
-- Helper: membership check
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_org_member(org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organization_members m
    WHERE m.organization_id = org_id AND m.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.org_role(org_id UUID)
RETURNS organization_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT m.role FROM public.organization_members m
  WHERE m.organization_id = org_id AND m.user_id = auth.uid()
  LIMIT 1;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.software_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Providers catalog is readable by authenticated users
DROP POLICY IF EXISTS "Providers are readable" ON public.integration_providers;
CREATE POLICY "Providers are readable"
  ON public.integration_providers FOR SELECT
  TO authenticated
  USING (true);

-- Organizations
DROP POLICY IF EXISTS "Members can view their organizations" ON public.organizations;
CREATE POLICY "Members can view their organizations"
  ON public.organizations FOR SELECT
  TO authenticated
  USING (public.is_org_member(id) OR public.is_admin());

DROP POLICY IF EXISTS "Owners and admins can update organizations" ON public.organizations;
CREATE POLICY "Owners and admins can update organizations"
  ON public.organizations FOR UPDATE
  TO authenticated
  USING (public.org_role(id) IN ('owner', 'administrator') OR public.is_admin());

DROP POLICY IF EXISTS "Authenticated users can create organizations" ON public.organizations;
CREATE POLICY "Authenticated users can create organizations"
  ON public.organizations FOR INSERT
  TO authenticated
  WITH CHECK (created_by = auth.uid() OR public.is_admin());

-- Members
DROP POLICY IF EXISTS "Members can view org membership" ON public.organization_members;
CREATE POLICY "Members can view org membership"
  ON public.organization_members FOR SELECT
  TO authenticated
  USING (public.is_org_member(organization_id) OR user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Users can join as owner on create" ON public.organization_members;
CREATE POLICY "Users can join as owner on create"
  ON public.organization_members FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() OR public.org_role(organization_id) IN ('owner', 'administrator') OR public.is_admin());

DROP POLICY IF EXISTS "Owners and admins can update members" ON public.organization_members;
CREATE POLICY "Owners and admins can update members"
  ON public.organization_members FOR UPDATE
  TO authenticated
  USING (public.org_role(organization_id) IN ('owner', 'administrator') OR public.is_admin());

DROP POLICY IF EXISTS "Owners and admins can remove members" ON public.organization_members;
CREATE POLICY "Owners and admins can remove members"
  ON public.organization_members FOR DELETE
  TO authenticated
  USING (public.org_role(organization_id) IN ('owner', 'administrator') OR user_id = auth.uid() OR public.is_admin());

-- Shared org-scoped policies
DROP POLICY IF EXISTS "Org members can view businesses" ON public.businesses;
CREATE POLICY "Org members can view businesses"
  ON public.businesses FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_admin());

DROP POLICY IF EXISTS "Org managers can write businesses" ON public.businesses;
CREATE POLICY "Org managers can write businesses"
  ON public.businesses FOR ALL TO authenticated
  USING (public.org_role(organization_id) IN ('owner', 'administrator', 'manager') OR public.is_admin())
  WITH CHECK (public.org_role(organization_id) IN ('owner', 'administrator', 'manager') OR public.is_admin());

DROP POLICY IF EXISTS "Org members can view transactions" ON public.transactions;
CREATE POLICY "Org members can view transactions"
  ON public.transactions FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_admin());

DROP POLICY IF EXISTS "Org managers can write transactions" ON public.transactions;
CREATE POLICY "Org managers can write transactions"
  ON public.transactions FOR ALL TO authenticated
  USING (public.org_role(organization_id) IN ('owner', 'administrator', 'manager') OR public.is_admin())
  WITH CHECK (public.org_role(organization_id) IN ('owner', 'administrator', 'manager') OR public.is_admin());

DROP POLICY IF EXISTS "Org members can view agents" ON public.ai_agents;
CREATE POLICY "Org members can view agents"
  ON public.ai_agents FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_admin());

DROP POLICY IF EXISTS "Org managers can write agents" ON public.ai_agents;
CREATE POLICY "Org managers can write agents"
  ON public.ai_agents FOR ALL TO authenticated
  USING (public.org_role(organization_id) IN ('owner', 'administrator', 'manager') OR public.is_admin())
  WITH CHECK (public.org_role(organization_id) IN ('owner', 'administrator', 'manager') OR public.is_admin());

DROP POLICY IF EXISTS "Org members can view software" ON public.software_applications;
CREATE POLICY "Org members can view software"
  ON public.software_applications FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_admin());

DROP POLICY IF EXISTS "Org managers can write software" ON public.software_applications;
CREATE POLICY "Org managers can write software"
  ON public.software_applications FOR ALL TO authenticated
  USING (public.org_role(organization_id) IN ('owner', 'administrator', 'manager') OR public.is_admin())
  WITH CHECK (public.org_role(organization_id) IN ('owner', 'administrator', 'manager') OR public.is_admin());

DROP POLICY IF EXISTS "Org members can view connections" ON public.integration_connections;
CREATE POLICY "Org members can view connections"
  ON public.integration_connections FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_admin());

DROP POLICY IF EXISTS "Org admins can manage connections" ON public.integration_connections;
CREATE POLICY "Org admins can manage connections"
  ON public.integration_connections FOR ALL TO authenticated
  USING (public.org_role(organization_id) IN ('owner', 'administrator') OR public.is_admin())
  WITH CHECK (public.org_role(organization_id) IN ('owner', 'administrator') OR public.is_admin());

DROP POLICY IF EXISTS "Org members can view audit logs" ON public.audit_logs;
CREATE POLICY "Org members can view audit logs"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_admin());

DROP POLICY IF EXISTS "Members can insert audit logs" ON public.audit_logs;
CREATE POLICY "Members can insert audit logs"
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (public.is_org_member(organization_id) OR public.is_admin());

-- ---------------------------------------------------------------------------
-- Auto-create organization for new users (alongside legacy artist row)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_display_name TEXT;
  v_org_id UUID;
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

  INSERT INTO public.organizations (name, slug, created_by, billing_email)
  VALUES (
    v_display_name || '''s Organization',
    lower(regexp_replace(v_display_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(NEW.id::text, 1, 8),
    NEW.id,
    NEW.email
  )
  RETURNING id INTO v_org_id;

  INSERT INTO public.organization_members (organization_id, user_id, role, accepted_at)
  VALUES (v_org_id, NEW.id, 'owner', NOW());

  RETURN NEW;
END;
$$;
