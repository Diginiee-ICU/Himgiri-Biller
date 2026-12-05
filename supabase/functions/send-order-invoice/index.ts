import { serve } from "https://deno.land/std@0.190.0/http/server.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface InvoiceItem {
  name: string;
  hsnCode?: string;
  quantity: number;
  price: number;
  taxableAmount?: number;
  lineTotal?: number;
}

interface OrderInvoiceRequest {
  invoiceNumber: string;
  customerEmail?: string;
  customerName?: string;
  companyName?: string;
  gstin?: string;
  deliveryAddress?: string;
  paymentMethod?: string;
  items: InvoiceItem[];
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  grandTotal: number;
}

function generateInvoiceHtml(inv: OrderInvoiceRequest): string {
  const rowsHtml = (inv.items || [])
    .map((it, idx) => {
      const hsn =
        it.hsnCode || (it.name.toLowerCase().includes("iron") ? "73269099" : "76169990");
      const qty = it.quantity || 1;
      const lineTotal = it.lineTotal ?? it.price * qty;
      const taxable = it.taxableAmount ?? Math.round((lineTotal / 1.18) * 100) / 100;
      return `
        <tr>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:center;">${idx + 1}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;"><strong>${it.name}</strong></td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:center;font-family:monospace;">${hsn}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:center;">${qty}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:right;font-family:monospace;">₹${taxable.toFixed(2)}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:bold;font-family:monospace;">₹${lineTotal.toFixed(2)}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <!DOCTYPE html>
    <html>
    <body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f8fafc;padding:20px;color:#0f172a;">
      <div style="max-width:680px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
        <div style="background:#0f172a;color:#fff;padding:22px 28px;border-bottom:4px solid #f97316;">
          <h1 style="margin:0;font-size:22px;">Himgiri Ladders</h1>
          <p style="margin:4px 0 0;color:#cbd5e1;font-size:12px;">Kieshna Enterprise • GSTIN: 09HFHPB4839F1ZB • Greater Noida, UP</p>
        </div>
        <div style="padding:24px 28px;">
          <p style="margin:0 0 12px;font-size:13px;">
            <strong>Invoice:</strong> ${inv.invoiceNumber}<br/>
            <strong>Billed To:</strong> ${inv.companyName || inv.customerName || "B2B Partner"}<br/>
            <strong>Buyer GSTIN:</strong> ${inv.gstin || "Unregistered / Commercial"}<br/>
            ${inv.deliveryAddress ? `<strong>Address:</strong> ${inv.deliveryAddress}<br/>` : ""}
          </p>
          <table style="width:100%;border-collapse:collapse;font-size:12px;margin:16px 0;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="padding:8px;">#</th>
                <th style="padding:8px;text-align:left;">Description</th>
                <th style="padding:8px;">HSN</th>
                <th style="padding:8px;">Qty</th>
                <th style="padding:8px;text-align:right;">Taxable</th>
                <th style="padding:8px;text-align:right;">Total</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <div style="background:#f8fafc;border-radius:8px;padding:14px;font-size:13px;">
            <div style="display:flex;justify-content:space-between;"><span>Taxable Value</span><strong>₹${inv.taxableTotal.toFixed(2)}</strong></div>
            ${inv.igstTotal > 0
              ? `<div style="display:flex;justify-content:space-between;"><span>IGST (18%)</span><strong>₹${inv.igstTotal.toFixed(2)}</strong></div>`
              : `<div style="display:flex;justify-content:space-between;"><span>CGST + SGST</span><strong>₹${(inv.cgstTotal + inv.sgstTotal).toFixed(2)}</strong></div>`
            }
            <div style="display:flex;justify-content:space-between;border-top:2px solid #0f172a;margin-top:8px;padding-top:8px;font-size:16px;">
              <strong>Grand Total</strong><strong>₹${inv.grandTotal.toFixed(2)}</strong>
            </div>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (!RESEND_API_KEY) {
      return new Response(JSON.stringify({ error: "RESEND_API_KEY is not configured" }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const payload: OrderInvoiceRequest = await req.json();
    const recipients = [payload.customerEmail, "codaptivesolutions@gmail.com"].filter(
      (e): e is string => Boolean(e && e.includes("@"))
    );

    const html = generateInvoiceHtml(payload);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Himgiri Ladders <invoices@kieshnaenterprise.com>",
        to: recipients,
        subject: `GST Tax Invoice ${payload.invoiceNumber} — Himgiri Ladders`,
        html,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      return new Response(JSON.stringify({ error: data?.message || "Resend API error" }), {
        status: res.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ ok: true, id: data.id }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Failed sending invoice" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
