import type { DocumentLineItem } from "@/types/documents";
import { inferLadderHsn } from "@/utils/bundlePricing";
import { calculateInvoiceBreakdown, isInterStateSupply } from "@/utils/invoiceCalculations";
import { STORE_METADATA } from "@/config/brand";

export type MartOrderStatus =
  | "pending"
  | "new"
  | "assigned"
  | "scheduled"
  | "processing"
  | "preparing"
  | "in_production"
  | "packed"
  | "out_for_delivery"
  | "dispatched"
  | "completed"
  | "delivered"
  | "cancelled";

export type StockflowStatus =
  | "new"
  | "assigned"
  | "scheduled"
  | "dispatched"
  | "delivered"
  | "cancelled";

export interface MartOrderItem {
  id?: string;
  name: string;
  quantity: number;
  price?: number;
  steps?: number;
  bundle_units?: number;
  sku?: string;
  hsnCode?: string;
}

export interface MartLiveOrder {
  id: string;
  order_number: string;
  user_id?: string | null;
  customer_name: string;
  customer_phone?: string;
  customer_email?: string;
  company_name?: string;
  gstin?: string;
  delivery_address: string;
  city?: string;
  state?: string;
  pincode?: string;
  items: MartOrderItem[];
  subtotal: number;
  discount: number;
  delivery_charge: number;
  total: number;
  payment_method: string;
  delivery_type: string;
  status: string;
  queue_position: number | null;
  orders_ahead: number;
  total_in_queue: number;
  estimated_minutes: number | null;
  assigned_foreman_id?: string | null;
  assigned_foreman_name?: string;
  foreman_remark?: string;
  stockflow_synced_at?: string | null;
  mart_created_at: string;
  mart_updated_at: string;
  synced_at: string;
  linked_document_id?: string | null;
  linked_network_invoice_id?: string | null;
}

export const ACTIVE_QUEUE_STATUSES = [
  "pending",
  "new",
  "processing",
  "assigned",
  "scheduled",
  "preparing",
  "in_production",
  "confirmed",
  "packed",
];

export function mapMartToStockflowStatus(status: string): StockflowStatus {
  switch ((status || "").toLowerCase()) {
    case "pending":
    case "new":
      return "new";
    case "assigned":
      return "assigned";
    case "processing":
    case "scheduled":
    case "preparing":
    case "in_production":
    case "packed":
      return "scheduled";
    case "out_for_delivery":
    case "dispatched":
    case "en_route":
      return "dispatched";
    case "completed":
    case "delivered":
      return "delivered";
    case "cancelled":
      return "cancelled";
    default:
      return "scheduled";
  }
}

export function mapStockflowToMartStatus(status: string): MartOrderStatus {
  switch ((status || "").toLowerCase()) {
    case "new":
      return "pending";
    case "assigned":
      return "assigned";
    case "scheduled":
      return "scheduled";
    case "dispatched":
      return "out_for_delivery";
    case "delivered":
      return "completed";
    case "cancelled":
      return "cancelled";
    default:
      return "processing";
  }
}

export async function createMartSignature(
  body: string,
  timestamp: string,
  secret: string
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${body}`));
  return Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyMartSignature(
  body: string,
  timestamp: string | null,
  signature: string | null,
  secret: string,
  now = Date.now()
): Promise<boolean> {
  if (!timestamp || !signature || !secret) return false;
  const tsNum = Number(timestamp);
  if (Number.isNaN(tsNum)) return false;

  const tsMs = timestamp.length <= 10 ? tsNum * 1000 : tsNum;
  if (Math.abs(now - tsMs) > 5 * 60 * 1000) return false;
  if (!/^[a-fA-F0-9]{64}$/.test(signature)) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const bytes = new Uint8Array(signature.match(/.{2}/g)?.map((b) => parseInt(b, 16)) ?? []);
  return crypto.subtle.verify("HMAC", key, bytes, encoder.encode(`${timestamp}.${body}`));
}

export function buildInvoiceDraftFromMartOrder(
  order: MartLiveOrder,
  sellerStateCode = STORE_METADATA.stateCode
) {
  const isInterState = isInterStateSupply(sellerStateCode, order.gstin || order.state);
  const rawItems: MartOrderItem[] =
    Array.isArray(order.items) && order.items.length > 0
      ? order.items
      : [{ name: "Himgiri Step Ladder Consignment", quantity: 1, price: order.total }];

  const calc = calculateInvoiceBreakdown({
    items: rawItems.map((it) => ({
      quantity: Number(it.quantity || 1),
      rate: Number(it.price || 0),
      discountPercent: 0,
      discountAmount: 0,
      taxRate: 18,
      taxType: "inclusive",
    })),
    defaultTaxType: "inclusive",
    overallDiscountType: "flat",
    overallDiscountValue: Number(order.discount || 0),
    showAdditionalCharges: Number(order.delivery_charge || 0) > 0,
    additionalChargesAmount: Number(order.delivery_charge || 0),
    autoRoundOff: true,
    manualRoundOff: 0,
    isInterState,
  });

  const lineItems: DocumentLineItem[] = rawItems.map((it, idx) => {
    const r = calc.recalculatedItems[idx];
    return {
      id: `mart-item-${idx}-${Date.now()}`,
      productName: it.name,
      sku: it.sku,
      hsn: it.hsnCode || inferLadderHsn(it.name),
      quantity: Number(it.quantity || 1),
      unit: "PCS",
      rate: Number(it.price || 0),
      taxType: "inclusive",
      discountPercent: r?.discountPercent || 0,
      discountAmount: r?.discountAmount || 0,
      taxRate: 18,
      taxableAmount: r?.taxableAmount || 0,
      cgstAmount: r?.cgstAmount || 0,
      sgstAmount: r?.sgstAmount || 0,
      igstAmount: r?.igstAmount || 0,
      lineTotal: r?.lineTotal || 0,
    };
  });

  return {
    items: lineItems,
    totals: calc.totals,
    isInterState,
  };
}
