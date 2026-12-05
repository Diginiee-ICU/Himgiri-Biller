import { supabase, isSupabaseConfigured } from "@/integrations/supabase/client";
import { extractStateCode } from "@/utils/invoiceCalculations";

export type PartyType = "customer" | "supplier";

export interface PartyRecord {
  id: string;
  org_id: string;
  party_type: PartyType;
  name: string;
  company_name?: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  state_code: string;
  pincode: string;
  gstin: string;
  pan: string;
  credit_limit?: number;
  opening_balance: number;
  balance_type: "receivable" | "payable";
  linked_org_id?: string | null;
  is_active: boolean;
  created_at?: string;
}

export interface CreditTransactionRecord {
  id: string;
  org_id: string;
  party_type: PartyType;
  party_id: string;
  type: "credit" | "debit" | "payment";
  amount: number;
  payment_mode: string;
  description: string;
  reference_id: string;
  reference_type: string;
  created_at: string;
}

export const partiesService = {
  async listCustomers(orgId: string): Promise<PartyRecord[]> {
    if (!orgId || !isSupabaseConfigured) return [];
    const { data, error } = await supabase
      .from("customers")
      .select("*")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("name", { ascending: true });

    if (error) throw new Error(error.message);
    return (data || []).map((row: any) => ({ ...row, party_type: "customer" as const }));
  },

  async listSuppliers(orgId: string): Promise<PartyRecord[]> {
    if (!orgId || !isSupabaseConfigured) return [];
    const { data, error } = await supabase
      .from("suppliers")
      .select("*")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("name", { ascending: true });

    if (error) throw new Error(error.message);
    return (data || []).map((row: any) => ({ ...row, party_type: "supplier" as const }));
  },

  async createCustomer(
    orgId: string,
    input: Partial<PartyRecord> & { name: string }
  ): Promise<PartyRecord> {
    const gstin = (input.gstin || "").trim().toUpperCase();
    const { data, error } = await supabase
      .from("customers")
      .insert({
        org_id: orgId,
        name: input.name.trim(),
        company_name: input.company_name || input.name.trim(),
        phone: input.phone || "",
        email: input.email || "",
        address: input.address || "",
        city: input.city || "",
        state: input.state || "",
        state_code: input.state_code || extractStateCode(gstin) || "09",
        pincode: input.pincode || "",
        gstin,
        pan: input.pan || (gstin.length >= 12 ? gstin.slice(2, 12) : ""),
        credit_limit: Number(input.credit_limit || 0),
        opening_balance: Number(input.opening_balance || 0),
        balance_type: input.balance_type || "receivable",
        linked_org_id: input.linked_org_id || null,
      })
      .select("*")
      .single();

    if (error || !data) throw new Error(error?.message || "Failed to create customer");
    return { ...(data as any), party_type: "customer" };
  },

  async createSupplier(
    orgId: string,
    input: Partial<PartyRecord> & { name: string }
  ): Promise<PartyRecord> {
    const gstin = (input.gstin || "").trim().toUpperCase();
    const { data, error } = await supabase
      .from("suppliers")
      .insert({
        org_id: orgId,
        name: input.name.trim(),
        phone: input.phone || "",
        email: input.email || "",
        address: input.address || "",
        city: input.city || "",
        state: input.state || "",
        state_code: input.state_code || extractStateCode(gstin) || "09",
        pincode: input.pincode || "",
        gstin,
        pan: input.pan || (gstin.length >= 12 ? gstin.slice(2, 12) : ""),
        opening_balance: Number(input.opening_balance || 0),
        balance_type: input.balance_type || "payable",
        linked_org_id: input.linked_org_id || null,
      })
      .select("*")
      .single();

    if (error || !data) throw new Error(error?.message || "Failed to create supplier");
    return { ...(data as any), party_type: "supplier" };
  },

  async listTransactions(
    orgId: string,
    partyType?: PartyType,
    partyId?: string
  ): Promise<CreditTransactionRecord[]> {
    if (!orgId || !isSupabaseConfigured) return [];
    let q = supabase
      .from("credit_transactions")
      .select("*")
      .eq("org_id", orgId)
      .order("created_at", { ascending: false });

    if (partyType) q = q.eq("party_type", partyType);
    if (partyId) q = q.eq("party_id", partyId);

    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data || []) as CreditTransactionRecord[];
  },

  async recordTransaction(
    orgId: string,
    input: Omit<CreditTransactionRecord, "id" | "org_id" | "created_at">,
    userId?: string
  ): Promise<CreditTransactionRecord> {
    const { data, error } = await supabase
      .from("credit_transactions")
      .insert({
        org_id: orgId,
        party_type: input.party_type,
        party_id: input.party_id,
        type: input.type,
        amount: Number(input.amount || 0),
        payment_mode: input.payment_mode || "Cash",
        description: input.description || "",
        reference_id: input.reference_id || "",
        reference_type: input.reference_type || "",
        created_by: userId || null,
      })
      .select("*")
      .single();

    if (error || !data) throw new Error(error?.message || "Failed to record Khata transaction");
    return data as CreditTransactionRecord;
  },
};
