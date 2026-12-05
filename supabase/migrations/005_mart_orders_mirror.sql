-- =============================================================================
-- HIMGIRI BILLER — 005 LIVE MART-MAIN ORDERS MIRROR & STOCKFLOW STATUS SYNC
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.mart_orders_mirror (
  id UUID PRIMARY KEY,
  order_number TEXT NOT NULL,
  user_id UUID,
  customer_name TEXT NOT NULL DEFAULT 'Wholesale Partner',
  customer_phone TEXT DEFAULT '',
  customer_email TEXT DEFAULT '',
  company_name TEXT DEFAULT '',
  gstin TEXT DEFAULT '',
  delivery_address TEXT DEFAULT '',
  city TEXT DEFAULT '',
  state TEXT DEFAULT '',
  pincode TEXT DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(15,2) NOT NULL DEFAULT 0,
  discount NUMERIC(15,2) NOT NULL DEFAULT 0,
  delivery_charge NUMERIC(15,2) NOT NULL DEFAULT 0,
  total NUMERIC(15,2) NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'cod',
  delivery_type TEXT NOT NULL DEFAULT 'freight_doorstep',
  status TEXT NOT NULL DEFAULT 'pending',
  queue_position INT,
  orders_ahead INT NOT NULL DEFAULT 0,
  total_in_queue INT NOT NULL DEFAULT 0,
  estimated_minutes INT,
  assigned_foreman_id UUID,
  assigned_foreman_name TEXT DEFAULT '',
  foreman_remark TEXT DEFAULT '',
  stockflow_synced_at TIMESTAMPTZ,
  mart_created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  mart_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mart_orders_status ON public.mart_orders_mirror (status, mart_created_at DESC);

CREATE TABLE IF NOT EXISTS public.mart_order_invoice_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mart_order_id UUID NOT NULL REFERENCES public.mart_orders_mirror(id) ON DELETE CASCADE,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  document_id UUID REFERENCES public.documents(id) ON DELETE SET NULL,
  network_invoice_id UUID REFERENCES public.network_invoices(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (mart_order_id, org_id)
);

ALTER TABLE public.mart_orders_mirror ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mart_order_invoice_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Primary seller admins view live mart orders"
ON public.mart_orders_mirror FOR SELECT TO authenticated
USING (public.is_primary_seller_admin());

CREATE POLICY "Primary seller admins manage mart order invoice links"
ON public.mart_order_invoice_links FOR ALL TO authenticated
USING (public.has_org_role(org_id, ARRAY['store_owner', 'admin', 'manager', 'accountant']))
WITH CHECK (public.has_org_role(org_id, ARRAY['store_owner', 'admin', 'manager', 'accountant']));

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.mart_orders_mirror;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.mart_order_invoice_links;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;
