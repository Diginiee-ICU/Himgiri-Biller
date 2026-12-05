-- =============================================================================
-- HIMGIRI BILLER — 004 B2B NETWORK INVOICING, AUTO-INWARD & REALTIME CDC
-- Adapted from CredSmart B2B Network for 100% Pure Supabase
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.network_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  sender_org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  sender_org_name TEXT NOT NULL DEFAULT '',
  sender_org_phone TEXT DEFAULT '',
  sender_org_email TEXT DEFAULT '',
  sender_org_gstin TEXT DEFAULT '',
  sender_org_address TEXT DEFAULT '',
  sender_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  sender_user_name TEXT DEFAULT '',
  recipient_org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  recipient_org_name TEXT NOT NULL DEFAULT '',
  recipient_phone TEXT DEFAULT '',
  recipient_email TEXT DEFAULT '',
  recipient_gstin TEXT DEFAULT '',
  recipient_address TEXT DEFAULT '',
  source_document_id UUID REFERENCES public.documents(id) ON DELETE SET NULL,
  mart_order_id UUID,
  invoice_number TEXT NOT NULL DEFAULT '',
  doc_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  payment_terms TEXT DEFAULT 'Due on Receipt',
  payment_method TEXT DEFAULT 'Credit',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(15,2) NOT NULL DEFAULT 0,
  discount_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  taxable_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  cgst_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  sgst_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  igst_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  tax_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  round_off NUMERIC(15,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  terms TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  purchase_invoice_id UUID,
  purchase_invoice_number TEXT DEFAULT '',
  rejection_reason TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  rejected_at TIMESTAMPTZ,
  CONSTRAINT chk_network_no_self_recipient CHECK (sender_org_id IS DISTINCT FROM recipient_org_id)
);

CREATE INDEX IF NOT EXISTS idx_net_inv_sender ON public.network_invoices (sender_org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_net_inv_recipient ON public.network_invoices (recipient_org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_net_inv_phone ON public.network_invoices (recipient_phone);
CREATE INDEX IF NOT EXISTS idx_net_inv_gstin ON public.network_invoices (upper(trim(recipient_gstin)));

CREATE TABLE IF NOT EXISTS public.network_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  recipient_org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  recipient_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  recipient_phone TEXT DEFAULT '',
  recipient_gstin TEXT DEFAULT '',
  recipient_org_name TEXT DEFAULT '',
  type TEXT NOT NULL DEFAULT 'sale_invoice_received',
  category TEXT DEFAULT 'inward',
  title TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'unread' CHECK (status IN ('unread', 'read')),
  action_status TEXT NOT NULL DEFAULT 'pending' CHECK (action_status IN ('pending', 'approved', 'rejected', 'cancelled')),
  network_invoice_id UUID REFERENCES public.network_invoices(id) ON DELETE CASCADE,
  action_url TEXT DEFAULT '',
  action_label TEXT DEFAULT '',
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_net_notif_recipient ON public.network_notifications (recipient_org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_net_notif_phone ON public.network_notifications (recipient_phone);

-- Helper: checks if the current user belongs to any org matching phone/GSTIN
CREATE OR REPLACE FUNCTION public.user_matches_network_target(
  p_recipient_org_id UUID,
  p_recipient_phone TEXT,
  p_recipient_gstin TEXT
)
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
      AND (
        o.id = p_recipient_org_id
        OR (
          COALESCE(trim(p_recipient_gstin), '') <> ''
          AND upper(trim(o.gstin)) = upper(trim(p_recipient_gstin))
        )
        OR (
          length(regexp_replace(COALESCE(p_recipient_phone, ''), '[^0-9]', '', 'g')) >= 10
          AND right(regexp_replace(COALESCE(o.phone, ''), '[^0-9]', '', 'g'), 10)
            = right(regexp_replace(COALESCE(p_recipient_phone, ''), '[^0-9]', '', 'g'), 10)
        )
      )
  );
$$;

-- Safe B2B Partner Discovery RPC (bypasses broad organizations RLS without exposing other tenants)
CREATE OR REPLACE FUNCTION public.lookup_network_organization(
  p_query TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_gstin TEXT DEFAULT NULL,
  p_exclude_org_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  phone TEXT,
  email TEXT,
  gstin TEXT,
  address TEXT,
  state_code TEXT,
  business_type TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_phone TEXT := right(regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g'), 10);
  v_clean_gstin TEXT := upper(trim(COALESCE(p_gstin, '')));
  v_clean_query TEXT := lower(trim(COALESCE(p_query, '')));
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT o.id, o.name, o.phone, o.email, o.gstin, o.address, o.state_code, o.business_type
  FROM public.organizations o
  WHERE (p_exclude_org_id IS NULL OR o.id <> p_exclude_org_id)
    AND (
      (length(v_clean_gstin) >= 10 AND upper(trim(o.gstin)) = v_clean_gstin)
      OR (length(v_clean_phone) = 10 AND right(regexp_replace(COALESCE(o.phone, ''), '[^0-9]', '', 'g'), 10) = v_clean_phone)
      OR (length(v_clean_query) >= 3 AND lower(o.name) LIKE '%' || v_clean_query || '%')
    )
  LIMIT 10;
END;
$$;

-- Enable RLS
ALTER TABLE public.network_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.network_notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Sender or matched recipient views network invoices"
ON public.network_invoices FOR SELECT TO authenticated
USING (
  public.is_org_member(sender_org_id)
  OR public.user_matches_network_target(recipient_org_id, recipient_phone, recipient_gstin)
);

CREATE POLICY "Sender org inserts network invoices"
ON public.network_invoices FOR INSERT TO authenticated
WITH CHECK (
  public.is_org_member(sender_org_id)
  AND (recipient_org_id IS NULL OR recipient_org_id <> sender_org_id)
);

CREATE POLICY "Sender or recipient updates network invoices"
ON public.network_invoices FOR UPDATE TO authenticated
USING (
  public.is_org_member(sender_org_id)
  OR public.user_matches_network_target(recipient_org_id, recipient_phone, recipient_gstin)
);

CREATE POLICY "Matched org views network notifications"
ON public.network_notifications FOR SELECT TO authenticated
USING (
  public.is_org_member(org_id)
  OR public.user_matches_network_target(recipient_org_id, recipient_phone, recipient_gstin)
);

CREATE POLICY "Authenticated org members insert network notifications"
ON public.network_notifications FOR INSERT TO authenticated
WITH CHECK (public.is_org_member(org_id));

CREATE POLICY "Matched recipient updates network notifications"
ON public.network_notifications FOR UPDATE TO authenticated
USING (
  public.is_org_member(org_id)
  OR public.user_matches_network_target(recipient_org_id, recipient_phone, recipient_gstin)
);

-- Enable Realtime Postgres CDC on B2B Network tables
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.network_invoices;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.network_notifications;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;

GRANT EXECUTE ON FUNCTION public.user_matches_network_target(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_network_organization(TEXT, TEXT, TEXT, UUID) TO authenticated;
