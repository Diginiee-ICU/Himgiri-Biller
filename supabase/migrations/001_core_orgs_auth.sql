-- =============================================================================
-- HIMGIRI BILLER — 001 CORE ORGS, AUTH PROFILES, INVITE KEYS & RLS HELPERS
-- 100% Pure Supabase PostgreSQL (No Ubuntu/Express Server)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Organizations (Multi-Tenant Businesses: Himgiri Ladders + B2B Partners)
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  legal_name TEXT,
  gstin TEXT DEFAULT '',
  pan TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  city TEXT DEFAULT '',
  state TEXT DEFAULT 'Uttar Pradesh',
  state_code TEXT DEFAULT '09',
  pincode TEXT DEFAULT '',
  logo_url TEXT DEFAULT '',
  invoice_prefix TEXT DEFAULT 'INV',
  tax_rate NUMERIC(5,2) DEFAULT 18.00,
  business_type TEXT DEFAULT 'Wholesale Hardware & Ladders',
  bank_name TEXT DEFAULT '',
  account_number TEXT DEFAULT '',
  ifsc TEXT DEFAULT '',
  account_holder TEXT DEFAULT '',
  upi_id TEXT DEFAULT '',
  is_primary_seller BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_organizations_gstin ON public.organizations (upper(trim(gstin)));
CREATE INDEX IF NOT EXISTS idx_organizations_phone ON public.organizations (phone);

-- 2. Organization Memberships
CREATE TABLE IF NOT EXISTS public.organization_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'store_owner' CHECK (
    role IN ('store_owner', 'admin', 'manager', 'accountant', 'b2b_partner')
  ),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, org_id)
);

CREATE INDEX IF NOT EXISTS idx_org_memberships_user ON public.organization_memberships (user_id);
CREATE INDEX IF NOT EXISTS idx_org_memberships_org ON public.organization_memberships (org_id);

-- 3. User Profiles (Partner approval, step rate, contact metadata)
CREATE TABLE IF NOT EXISTS public.profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  phone TEXT,
  email TEXT,
  company_name TEXT,
  gstin TEXT,
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    approval_status IN ('pending', 'approved', 'rejected')
  ),
  step_rate NUMERIC(12,2) NOT NULL DEFAULT 0,
  registration_key_used TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Registration Invite Keys (Adapted from Mart-main)
CREATE TABLE IF NOT EXISTS public.registration_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  key_code TEXT NOT NULL UNIQUE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  max_uses INT NOT NULL DEFAULT 1,
  uses_count INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Store Settings (Branding, Theme, Watermark, Notifications)
CREATE TABLE IF NOT EXISTS public.store_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  setting_key TEXT NOT NULL,
  setting_value JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, setting_key)
);

-- =============================================================================
-- SECURITY DEFINER RLS HELPERS
-- =============================================================================

CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_memberships m
    WHERE m.org_id = p_org_id
      AND m.user_id = auth.uid()
      AND m.is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.has_org_role(p_org_id UUID, p_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_memberships m
    WHERE m.org_id = p_org_id
      AND m.user_id = auth.uid()
      AND m.is_active = TRUE
      AND m.role = ANY (p_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_primary_seller_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_memberships m
    JOIN public.organizations o ON o.id = m.org_id
    WHERE m.user_id = auth.uid()
      AND m.is_active = TRUE
      AND o.is_primary_seller = TRUE
      AND m.role IN ('store_owner', 'admin', 'manager')
  );
$$;

-- Trigger preventing self-escalation of approval_status or step_rate by non-admins
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('role', true) IN ('service_role', 'postgres') OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_primary_seller_admin() THEN
    NEW.approval_status := OLD.approval_status;
    NEW.step_rate := OLD.step_rate;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_privilege_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_privilege_escalation
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_profile_privilege_escalation();

-- Enable RLS
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registration_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;

-- Organizations policies
CREATE POLICY "Members view own organizations"
ON public.organizations FOR SELECT TO authenticated
USING (public.is_org_member(id) OR created_by = auth.uid());

CREATE POLICY "Authenticated users can create organizations"
ON public.organizations FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid() OR created_by IS NULL);

CREATE POLICY "Owners and admins update organizations"
ON public.organizations FOR UPDATE TO authenticated
USING (public.has_org_role(id, ARRAY['store_owner', 'admin']))
WITH CHECK (public.has_org_role(id, ARRAY['store_owner', 'admin']));

-- Memberships policies
CREATE POLICY "Users view own memberships or org team"
ON public.organization_memberships FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.has_org_role(org_id, ARRAY['store_owner', 'admin', 'manager']));

CREATE POLICY "Creator or org admin inserts memberships"
ON public.organization_memberships FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  OR public.has_org_role(org_id, ARRAY['store_owner', 'admin'])
);

CREATE POLICY "Org admins update memberships"
ON public.organization_memberships FOR UPDATE TO authenticated
USING (public.has_org_role(org_id, ARRAY['store_owner', 'admin']));

-- Profiles policies
CREATE POLICY "Users view own profile or seller admins view all"
ON public.profiles FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_primary_seller_admin());

CREATE POLICY "Users insert own profile"
ON public.profiles FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users or seller admins update profiles"
ON public.profiles FOR UPDATE TO authenticated
USING (user_id = auth.uid() OR public.is_primary_seller_admin());

-- Registration keys policies
CREATE POLICY "Seller admins manage registration keys"
ON public.registration_keys FOR ALL TO authenticated
USING (public.is_primary_seller_admin())
WITH CHECK (public.is_primary_seller_admin());

-- Store settings policies
CREATE POLICY "Members read store settings"
ON public.store_settings FOR SELECT TO authenticated
USING (public.is_org_member(org_id));

CREATE POLICY "Managers write store settings"
ON public.store_settings FOR ALL TO authenticated
USING (public.has_org_role(org_id, ARRAY['store_owner', 'admin', 'manager']))
WITH CHECK (public.has_org_role(org_id, ARRAY['store_owner', 'admin', 'manager']));

GRANT EXECUTE ON FUNCTION public.is_org_member(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_org_role(UUID, TEXT[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_primary_seller_admin() TO authenticated;
