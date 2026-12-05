import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-mart-timestamp, x-mart-signature",
};

const ACTIVE_QUEUE_STATUSES = [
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

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function createHmacSignature(body: string, timestamp: string, secret: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${body}`));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function verifyHmacSignature(
  body: string,
  timestamp: string | null,
  signature: string | null,
  secret: string
) {
  if (!timestamp || !signature || !secret) return false;
  const tsNum = Number(timestamp);
  if (Number.isNaN(tsNum)) return false;
  const tsMs = timestamp.length <= 10 ? tsNum * 1000 : tsNum;
  if (Math.abs(Date.now() - tsMs) > 5 * 60 * 1000) return false;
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

function mapStatusToStockflow(status: string): string {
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

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const martUrl = Deno.env.get("MART_SUPABASE_URL");
    const martKey = Deno.env.get("MART_SUPABASE_SERVICE_ROLE_KEY");
    const stockflowUrl = Deno.env.get("STOCKFLOW_PLANNER_URL") || "https://erp.himgiriladders.in";
    const signingSecret = Deno.env.get("MART_ORDERS_SIGNING_SECRET") || "";

    const billerAdmin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const rawBody = await req.text();
    const url = new URL(req.url);
    const parsedBody = rawBody ? JSON.parse(rawBody) : {};
    const action = url.searchParams.get("action") || parsedBody.action || "sync_from_mart";

    // 1. Public HMAC-verified webhook from Mart-main DB Webhook or Stockflow Planner
    if (action === "ingest_webhook") {
      const ts = req.headers.get("x-mart-timestamp");
      const sig = req.headers.get("x-mart-signature");
      const valid = await verifyHmacSignature(rawBody, ts, sig, signingSecret);
      if (!valid) return json({ error: "Invalid HMAC signature" }, 401);

      const rec = parsedBody.record || parsedBody;
      const orderId = rec.id || rec.order_id;
      if (!orderId) return json({ error: "Missing order id" }, 400);

      const { error } = await billerAdmin.from("mart_orders_mirror").upsert(
        {
          id: orderId,
          order_number: `ORD-${String(orderId).slice(0, 8).toUpperCase()}`,
          user_id: rec.user_id || null,
          customer_name: rec.customer_name || rec.company_name || "Mart Wholesale Partner",
          customer_phone: rec.customer_phone || "",
          customer_email: rec.customer_email || "",
          company_name: rec.company_name || "",
          gstin: rec.gstin || "",
          delivery_address: rec.delivery_address || "Standard Doorstep Freight",
          city: rec.city || "",
          state: rec.state || "",
          pincode: rec.pincode || "",
          items: Array.isArray(rec.items) ? rec.items : [],
          subtotal: Number(rec.subtotal || 0),
          discount: Number(rec.discount || 0),
          delivery_charge: Number(rec.delivery_charge || 0),
          total: Number(rec.total || 0),
          payment_method: rec.payment_method || "cod",
          delivery_type: rec.delivery_type || "freight_doorstep",
          status: rec.status || "pending",
          assigned_foreman_id: rec.assigned_foreman_id || null,
          assigned_foreman_name: rec.assigned_foreman_name || "",
          foreman_remark: rec.foreman_remark || "",
          stockflow_synced_at: rec.stockflow_synced_at || new Date().toISOString(),
          mart_created_at: rec.created_at || new Date().toISOString(),
          mart_updated_at: rec.updated_at || new Date().toISOString(),
          synced_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

      if (error) return json({ error: error.message }, 500);
      return json({ ok: true, orderId });
    }

    // 2. Require authenticated primary seller admin for sync_from_mart & update_status
    const authHeader = req.headers.get("Authorization") || "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    if (!jwt) return json({ error: "Authorization required" }, 401);

    const { data: userRes, error: authErr } = await billerAdmin.auth.getUser(jwt);
    if (authErr || !userRes?.user) return json({ error: "Invalid token" }, 401);

    const { data: sellerMember } = await billerAdmin
      .from("organization_memberships")
      .select("role, organizations!inner(is_primary_seller)")
      .eq("user_id", userRes.user.id)
      .eq("is_active", true)
      .eq("organizations.is_primary_seller", true)
      .in("role", ["store_owner", "admin", "manager"])
      .limit(1);

    if (!sellerMember || sellerMember.length === 0) {
      return json({ error: "Only Himgiri primary seller admins can access live Mart orders" }, 403);
    }

    if (!martUrl || !martKey) {
      return json({ error: "MART_SUPABASE_URL / MART_SUPABASE_SERVICE_ROLE_KEY not configured" }, 503);
    }

    const martClient = createClient(martUrl, martKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (action === "sync_from_mart") {
      const { data: martOrders, error: fetchErr } = await martClient
        .from("orders")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);

      if (fetchErr) return json({ error: fetchErr.message }, 500);

      const addressIds = (martOrders || []).map((o: any) => o.address_id).filter(Boolean);
      const userIds = (martOrders || []).map((o: any) => o.user_id).filter(Boolean);

      const [{ data: addresses }, { data: profiles }] = await Promise.all([
        addressIds.length ? martClient.from("addresses").select("*").in("id", addressIds) : { data: [] },
        userIds.length ? martClient.from("profiles").select("*").in("user_id", userIds) : { data: [] },
      ]);

      const addrMap = new Map((addresses || []).map((a: any) => [a.id, a]));
      const profMap = new Map((profiles || []).map((p: any) => [p.user_id, p]));

      const activeQueueOrders = (martOrders || [])
        .filter((o: any) => ACTIVE_QUEUE_STATUSES.includes(String(o.status || "").toLowerCase()))
        .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

      const rows = (martOrders || []).map((o: any) => {
        const addr = o.address_id ? addrMap.get(o.address_id) : null;
        const prof = o.user_id ? profMap.get(o.user_id) : null;
        const qIdx = activeQueueOrders.findIndex((q: any) => q.id === o.id);
        const inQueue = qIdx >= 0;

        return {
          id: o.id,
          order_number: `ORD-${String(o.id).slice(0, 8).toUpperCase()}`,
          user_id: o.user_id || null,
          customer_name: prof?.company_name || prof?.full_name || addr?.label || "B2B Wholesale Partner",
          customer_phone: prof?.phone || addr?.phone || "",
          customer_email: prof?.email || "",
          company_name: prof?.company_name || addr?.label || "",
          gstin: prof?.gstin || "",
          delivery_address: addr?.full_address || "Direct Doorstep Freight",
          city: addr?.city || "",
          state: addr?.state || "",
          pincode: addr?.pincode || "",
          items: Array.isArray(o.items) ? o.items : [],
          subtotal: Number(o.subtotal || 0),
          discount: Number(o.discount || 0),
          delivery_charge: Number(o.delivery_charge || 0),
          total: Number(o.total || 0),
          payment_method: o.payment_method || "cod",
          delivery_type: o.delivery_type || "freight_doorstep",
          status: o.status || "pending",
          queue_position: inQueue ? qIdx + 1 : null,
          orders_ahead: inQueue ? qIdx : 0,
          total_in_queue: activeQueueOrders.length,
          estimated_minutes: inQueue ? qIdx * 35 + 20 : null,
          mart_created_at: o.created_at,
          mart_updated_at: o.updated_at || o.created_at,
          synced_at: new Date().toISOString(),
        };
      });

      if (rows.length > 0) {
        const { error: upsertErr } = await billerAdmin
          .from("mart_orders_mirror")
          .upsert(rows, { onConflict: "id" });
        if (upsertErr) return json({ error: upsertErr.message }, 500);
      }

      return json({ ok: true, syncedCount: rows.length });
    }

    if (action === "update_status") {
      const { orderId, status, remark } = parsedBody;
      if (!orderId || !status) return json({ error: "orderId and status are required" }, 400);

      const nowIso = new Date().toISOString();
      const { data: updatedMart, error: martErr } = await martClient
        .from("orders")
        .update({ status, updated_at: nowIso })
        .eq("id", orderId)
        .select("*")
        .single();

      if (martErr) return json({ error: `Mart update failed: ${martErr.message}` }, 500);

      let stockflowSynced = false;
      if (signingSecret) {
        const sfPayload = JSON.stringify({
          order_id: orderId,
          customer_name: parsedBody.customerName || "Himgiri B2B Partner",
          delivery_address: parsedBody.deliveryAddress || "Doorstep Freight",
          items: Array.isArray(updatedMart?.items) && updatedMart.items.length > 0
            ? updatedMart.items.map((it: any) => ({
                name: it.name || "Ladder Item",
                quantity: Number(it.quantity || 1),
                price: Number(it.price || 0),
                steps: it.steps,
                sku: it.sku,
              }))
            : [{ name: "Himgiri Ladder Order", quantity: 1, price: Number(updatedMart?.total || 0) }],
          total: Number(updatedMart?.total || 0),
          status: mapStatusToStockflow(status),
          notes: remark || undefined,
          updated_at: nowIso,
        });
        const ts = Math.floor(Date.now() / 1000).toString();
        const sig = await createHmacSignature(sfPayload, ts, signingSecret);

        const targetUrl = `${stockflowUrl.replace(/\/+$/, "")}/api/public/mart-orders`;
        try {
          const sfRes = await fetch(targetUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-mart-timestamp": ts,
              "x-mart-signature": sig,
            },
            body: sfPayload,
          });
          stockflowSynced = sfRes.ok;
        } catch (err) {
          console.warn("[mart-orders-bridge] Stockflow webhook notice:", err);
        }
      }

      await billerAdmin
        .from("mart_orders_mirror")
        .update({
          status,
          foreman_remark: remark || "",
          mart_updated_at: nowIso,
          stockflow_synced_at: stockflowSynced ? nowIso : undefined,
          synced_at: nowIso,
        })
        .eq("id", orderId);

      return json({ ok: true, orderId, status, martSynced: true, stockflowSynced });
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    console.error("mart-orders-bridge error:", err);
    return json({ error: err instanceof Error ? err.message : "Internal error" }, 500);
  }
});
