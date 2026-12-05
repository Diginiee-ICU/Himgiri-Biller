import { describe, it, expect } from "vitest";
import {
  createMartSignature,
  verifyMartSignature,
  mapMartToStockflowStatus,
  mapStockflowToMartStatus,
  buildInvoiceDraftFromMartOrder,
  type MartLiveOrder,
} from "@/lib/martOrdersBridge";

describe("Mart-main & Stockflow Bidirectional Bridge", () => {
  it("signs and verifies HMAC-SHA256 webhooks and rejects stale timestamps", async () => {
    const body = JSON.stringify({ order_id: "ord-123", status: "dispatched" });
    const secret = "test-mart-secret";
    const nowSec = Math.floor(Date.now() / 1000).toString();
    const sig = await createMartSignature(body, nowSec, secret);

    expect(await verifyMartSignature(body, nowSec, sig, secret)).toBe(true);
    expect(await verifyMartSignature(body, nowSec, sig, "wrong-secret")).toBe(false);

    const staleSec = String(Math.floor(Date.now() / 1000) - 600);
    const staleSig = await createMartSignature(body, staleSec, secret);
    expect(await verifyMartSignature(body, staleSec, staleSig, secret)).toBe(false);
  });

  it("maps statuses accurately between Mart-main and Stockflow Planner", () => {
    expect(mapMartToStockflowStatus("pending")).toBe("new");
    expect(mapMartToStockflowStatus("processing")).toBe("scheduled");
    expect(mapMartToStockflowStatus("out_for_delivery")).toBe("dispatched");
    expect(mapMartToStockflowStatus("completed")).toBe("delivered");
    expect(mapStockflowToMartStatus("dispatched")).toBe("out_for_delivery");
    expect(mapStockflowToMartStatus("delivered")).toBe("completed");
  });

  it("converts a Mart Live Order into an 18% GST Invoice draft with ladder HSNs", () => {
    const order: MartLiveOrder = {
      id: "ord-uuid-1",
      order_number: "ORD-12345678",
      customer_name: "Metro Hardware",
      gstin: "09ABCDE1234F1Z5",
      delivery_address: "Noida Sector 62",
      items: [{ name: "Himgiri 5-Step Aluminium Ladder", quantity: 2, price: 1180 }],
      subtotal: 2360,
      discount: 0,
      delivery_charge: 0,
      total: 2360,
      payment_method: "upi",
      delivery_type: "freight_doorstep",
      status: "processing",
      queue_position: 1,
      orders_ahead: 0,
      total_in_queue: 2,
      estimated_minutes: 20,
      mart_created_at: "2026-12-05T10:00:00Z",
      mart_updated_at: "2026-12-05T10:05:00Z",
      synced_at: "2026-12-05T10:05:00Z",
    };

    const draft = buildInvoiceDraftFromMartOrder(order, "09");
    expect(draft.isInterState).toBe(false);
    expect(draft.items[0].hsn).toBe("76169990");
    expect(draft.totals.taxableTotal).toBe(2000);
    expect(draft.totals.cgstTotal).toBe(180);
    expect(draft.totals.sgstTotal).toBe(180);
    expect(draft.totals.grandTotal).toBe(2360);
  });
});
