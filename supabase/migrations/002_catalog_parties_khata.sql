-- =============================================================================
-- HIMGIRI BILLER — 002 CATALOG, PARTIES & UDHAR KHATA LEDGER
-- =============================================================================

-- 1. Products (Ladder SKUs & B2B Catalog Items)
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sku TEXT DEFAULT '',
  barcode TEXT DEFAULT '',
  hsn_code TEXT DEFAULT '76169990',
  category TEXT DEFAULT 'Ladders',
  material TEXT DEFAULT '',
  steps INT,
  unit TEXT NOT NULL DEFAULT 'PCS',
  alt_unit TEXT,
  alt_unit_conversion NUMERIC(12,4),
  purchase_price NUMERIC(15,2) NOT NULL DEFAULT 0,
  selling_price NUMERIC(15,2) NOT NULL DEFAULT 0,
  mrp NUMERIC(15,2) NOT NULL DEFAULT 0,
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18.00,
  stock_quantity NUMERIC(15,2) NOT NULL DEFAULT 0,
  low_stock_alert NUMERIC(15,2) NOT NULL DEFAULT 5,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_org ON public.products (org_id);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON public.products (org_id, barcode);

-- 2. Customers
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  company_name TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  city TEXT DEFAULT '',
  state TEXT DEFAULT '',
  state_code TEXT DEFAULT '',
  pincode TEXT DEFAULT '',
  gstin TEXT DEFAULT '',
  pan TEXT DEFAULT '',
  credit_limit NUMERIC(15,2) NOT NULL DEFAULT 0,
  opening_balance NUMERIC(15,2) NOT NULL DEFAULT 0,
  balance_type TEXT NOT NULL DEFAULT 'receivable' CHECK (balance_type IN ('receivable', 'payable')),
  linked_org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_org ON public.customers (org_id);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers (org_id, phone);
CREATE INDEX IF NOT EXISTS idx_customers_gstin ON public.customers (org_id, upper(trim(gstin)));

-- 3. Suppliers
CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  city TEXT DEFAULT '',
  state TEXT DEFAULT '',
  state_code TEXT DEFAULT '',
  pincode TEXT DEFAULT '',
  gstin TEXT DEFAULT '',
  pan TEXT DEFAULT '',
  opening_balance NUMERIC(15,2) NOT NULL DEFAULT 0,
  balance_type TEXT NOT NULL DEFAULT 'payable' CHECK (balance_type IN ('receivable', 'payable')),
  linked_org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_suppliers_org ON public.suppliers (org_id);
CREATE INDEX IF NOT EXISTS idx_suppliers_gstin ON public.suppliers (org_id, upper(trim(gstin)));

-- 4. Credit Transactions (Udhar Khata Ledger)
CREATE TABLE IF NOT EXISTS public.credit_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  party_type TEXT NOT NULL CHECK (party_type IN ('customer', 'supplier')),
  party_id UUID NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('credit', 'debit', 'payment')),
  amount NUMERIC(15,2) NOT NULL CHECK (amount >= 0),
  payment_mode TEXT DEFAULT 'Cash',
  description TEXT DEFAULT '',
  reference_id TEXT DEFAULT '',
  reference_type TEXT DEFAULT '',
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credit_txns_org_party ON public.credit_transactions (org_id, party_type, party_id, created_at DESC);

-- Enable RLS
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Org members manage products"
ON public.products FOR ALL TO authenticated
USING (public.is_org_member(org_id))
WITH CHECK (public.is_org_member(org_id));

CREATE POLICY "Org members manage customers"
ON public.customers FOR ALL TO authenticated
USING (public.is_org_member(org_id))
WITH CHECK (public.is_org_member(org_id));

CREATE POLICY "Org members manage suppliers"
ON public.suppliers FOR ALL TO authenticated
USING (public.is_org_member(org_id))
WITH CHECK (public.is_org_member(org_id));

CREATE POLICY "Org members manage credit transactions"
ON public.credit_transactions FOR ALL TO authenticated
USING (public.is_org_member(org_id))
WITH CHECK (public.is_org_member(org_id));
