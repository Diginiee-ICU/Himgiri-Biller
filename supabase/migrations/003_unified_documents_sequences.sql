-- =============================================================================
-- HIMGIRI BILLER — 003 UNIFIED DOCUMENTS, LINE ITEMS & ATOMIC SEQUENCES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL CHECK (
    doc_type IN (
      'sales_invoice',
      'quotation',
      'proforma_invoice',
      'delivery_challan',
      'credit_note',
      'debit_note',
      'sales_return',
      'purchase_invoice',
      'purchase_return',
      'payment_in',
      'payment_out'
    )
  ),
  document_number TEXT NOT NULL,
  reference_number TEXT DEFAULT '',
  original_invoice_number TEXT DEFAULT '',
  original_invoice_date DATE,
  return_reason TEXT DEFAULT '',
  party_id UUID,
  party_type TEXT DEFAULT 'customer' CHECK (party_type IN ('customer', 'supplier')),
  party_name TEXT NOT NULL,
  party_phone TEXT DEFAULT '',
  party_email TEXT DEFAULT '',
  party_gstin TEXT DEFAULT '',
  party_address TEXT DEFAULT '',
  billing_address TEXT DEFAULT '',
  billing_pincode TEXT DEFAULT '',
  place_of_supply TEXT DEFAULT '09-Uttar Pradesh',
  default_tax_type TEXT NOT NULL DEFAULT 'exclusive' CHECK (default_tax_type IN ('exclusive', 'inclusive')),
  doc_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  payment_terms TEXT DEFAULT 'Due on Receipt',
  payment_method TEXT DEFAULT 'Credit',
  subtotal NUMERIC(15,2) NOT NULL DEFAULT 0,
  discount_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  taxable_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  cgst_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  sgst_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  igst_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  tax_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  round_off NUMERIC(15,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  balance_due NUMERIC(15,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (
    status IN ('paid', 'partial', 'unpaid', 'overdue', 'draft', 'cancelled', 'received', 'sent', 'converted')
  ),
  notes TEXT DEFAULT '',
  terms TEXT DEFAULT '',
  transport_details JSONB DEFAULT '{}'::jsonb,
  mart_order_id UUID,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, doc_type, document_number)
);

CREATE INDEX IF NOT EXISTS idx_documents_org_type_date ON public.documents (org_id, doc_type, doc_date DESC);
CREATE INDEX IF NOT EXISTS idx_documents_mart_order ON public.documents (mart_order_id);

CREATE TABLE IF NOT EXISTS public.document_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  barcode TEXT DEFAULT '',
  sku TEXT DEFAULT '',
  hsn_code TEXT DEFAULT '76169990',
  quantity NUMERIC(15,3) NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'PCS',
  alt_unit TEXT,
  alt_qty NUMERIC(15,3),
  alt_unit_conversion NUMERIC(12,4),
  rate NUMERIC(15,2) NOT NULL DEFAULT 0,
  tax_type TEXT NOT NULL DEFAULT 'exclusive' CHECK (tax_type IN ('exclusive', 'inclusive')),
  discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 18,
  taxable_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  cgst_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  sgst_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  igst_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  line_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_document_items_doc ON public.document_items (document_id);

CREATE TABLE IF NOT EXISTS public.invoice_sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  sales_prefix TEXT NOT NULL DEFAULT 'INV',
  sales_counter INT NOT NULL DEFAULT 0,
  quotation_prefix TEXT NOT NULL DEFAULT 'QTN',
  quotation_counter INT NOT NULL DEFAULT 0,
  proforma_prefix TEXT NOT NULL DEFAULT 'PIF',
  proforma_counter INT NOT NULL DEFAULT 0,
  challan_prefix TEXT NOT NULL DEFAULT 'DC',
  challan_counter INT NOT NULL DEFAULT 0,
  purchase_prefix TEXT NOT NULL DEFAULT 'PI',
  purchase_counter INT NOT NULL DEFAULT 0,
  return_prefix TEXT NOT NULL DEFAULT 'RET',
  return_counter INT NOT NULL DEFAULT 0,
  payment_prefix TEXT NOT NULL DEFAULT 'PAY',
  payment_counter INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Atomic sequential document numbering RPC
CREATE OR REPLACE FUNCTION public.next_document_number(p_org_id UUID, p_doc_type TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seq public.invoice_sequences%ROWTYPE;
  v_year TEXT := to_char(CURRENT_DATE, 'YYYY');
  v_prefix TEXT;
  v_next INT;
BEGIN
  IF NOT public.is_org_member(p_org_id) THEN
    RAISE EXCEPTION 'Unauthorized organization access';
  END IF;

  INSERT INTO public.invoice_sequences (org_id)
  VALUES (p_org_id)
  ON CONFLICT (org_id) DO NOTHING;

  SELECT * INTO v_seq
  FROM public.invoice_sequences
  WHERE org_id = p_org_id
  FOR UPDATE;

  IF p_doc_type = 'sales_invoice' THEN
    v_prefix := v_seq.sales_prefix;
    v_next := v_seq.sales_counter + 1;
    UPDATE public.invoice_sequences SET sales_counter = v_next, updated_at = NOW() WHERE org_id = p_org_id;
  ELSIF p_doc_type = 'quotation' THEN
    v_prefix := v_seq.quotation_prefix;
    v_next := v_seq.quotation_counter + 1;
    UPDATE public.invoice_sequences SET quotation_counter = v_next, updated_at = NOW() WHERE org_id = p_org_id;
  ELSIF p_doc_type = 'proforma_invoice' THEN
    v_prefix := v_seq.proforma_prefix;
    v_next := v_seq.proforma_counter + 1;
    UPDATE public.invoice_sequences SET proforma_counter = v_next, updated_at = NOW() WHERE org_id = p_org_id;
  ELSIF p_doc_type = 'delivery_challan' THEN
    v_prefix := v_seq.challan_prefix;
    v_next := v_seq.challan_counter + 1;
    UPDATE public.invoice_sequences SET challan_counter = v_next, updated_at = NOW() WHERE org_id = p_org_id;
  ELSIF p_doc_type = 'purchase_invoice' THEN
    v_prefix := v_seq.purchase_prefix;
    v_next := v_seq.purchase_counter + 1;
    UPDATE public.invoice_sequences SET purchase_counter = v_next, updated_at = NOW() WHERE org_id = p_org_id;
  ELSIF p_doc_type IN ('sales_return', 'purchase_return', 'credit_note', 'debit_note') THEN
    v_prefix := v_seq.return_prefix;
    v_next := v_seq.return_counter + 1;
    UPDATE public.invoice_sequences SET return_counter = v_next, updated_at = NOW() WHERE org_id = p_org_id;
  ELSE
    v_prefix := v_seq.payment_prefix;
    v_next := v_seq.payment_counter + 1;
    UPDATE public.invoice_sequences SET payment_counter = v_next, updated_at = NOW() WHERE org_id = p_org_id;
  END IF;

  RETURN v_prefix || '-' || v_year || '-' || lpad(v_next::TEXT, 3, '0');
END;
$$;

-- Atomic product stock adjustment RPC
CREATE OR REPLACE FUNCTION public.adjust_product_stock(
  p_org_id UUID,
  p_product_id UUID,
  p_delta NUMERIC
)
RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_stock NUMERIC;
BEGIN
  IF NOT public.is_org_member(p_org_id) THEN
    RAISE EXCEPTION 'Unauthorized organization access';
  END IF;

  UPDATE public.products
  SET stock_quantity = GREATEST(0, COALESCE(stock_quantity, 0) + p_delta),
      updated_at = NOW()
  WHERE id = p_product_id AND org_id = p_org_id
  RETURNING stock_quantity INTO v_new_stock;

  RETURN COALESCE(v_new_stock, 0);
END;
$$;

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_sequences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Org members manage documents"
ON public.documents FOR ALL TO authenticated
USING (public.is_org_member(org_id))
WITH CHECK (public.is_org_member(org_id));

CREATE POLICY "Org members manage document items"
ON public.document_items FOR ALL TO authenticated
USING (public.is_org_member(org_id))
WITH CHECK (public.is_org_member(org_id));

CREATE POLICY "Org members manage invoice sequences"
ON public.invoice_sequences FOR ALL TO authenticated
USING (public.is_org_member(org_id))
WITH CHECK (public.is_org_member(org_id));

GRANT EXECUTE ON FUNCTION public.next_document_number(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(UUID, UUID, NUMERIC) TO authenticated;
