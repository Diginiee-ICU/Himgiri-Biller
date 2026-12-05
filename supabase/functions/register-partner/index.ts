import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const clean = raw.trim();
  if (!clean) return null;
  return clean.startsWith("+") ? clean : `+91${clean}`;
}

function deriveStateCode(gstin?: string | null): string {
  const clean = (gstin || "").trim();
  if (/^\d{2}/.test(clean)) return clean.slice(0, 2);
  return "09";
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const {
      email,
      password,
      full_name,
      phone,
      company_name,
      gstin,
      address,
      invite_key,
    } = await req.json();

    const cleanKey = typeof invite_key === "string" ? invite_key.trim() : "";
    if (!cleanKey) {
      return jsonResponse(
        { error: "An Admin Invite Key is required to register a B2B partner account." },
        400
      );
    }

    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!cleanEmail || !password || typeof password !== "string" || password.length < 6) {
      return jsonResponse(
        { error: "Valid email and password (minimum 6 characters) are required." },
        400
      );
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. Validate Invite Key
    const { data: keyRecord, error: keyErr } = await adminClient
      .from("registration_keys")
      .select("*")
      .eq("key_code", cleanKey)
      .eq("is_active", true)
      .single();

    if (keyErr || !keyRecord) {
      return jsonResponse({ error: "Invalid or inactive Admin Invite Key." }, 400);
    }

    if (keyRecord.max_uses > 0 && keyRecord.uses_count >= keyRecord.max_uses) {
      return jsonResponse({ error: "This Admin Invite Key has reached its usage limit." }, 400);
    }

    // 2. Create confirmed auth user
    const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
      email: cleanEmail,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: full_name || null,
        company_name: company_name || null,
      },
    });

    if (createError || !newUser.user) {
      return jsonResponse({ error: createError?.message || "Failed to create account." }, 400);
    }

    // 3. Increment key usage
    await adminClient
      .from("registration_keys")
      .update({
        uses_count: (keyRecord.uses_count || 0) + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", keyRecord.id);

    const phoneFormatted = normalizePhone(phone);
    const cleanGstin = typeof gstin === "string" ? gstin.trim().toUpperCase() : "";
    const orgName =
      (typeof company_name === "string" && company_name.trim()) ||
      (typeof full_name === "string" && full_name.trim()) ||
      cleanEmail.split("@")[0];

    // 4. Provision partner's own organization so they can participate in B2B Network immediately
    const { data: partnerOrg, error: orgErr } = await adminClient
      .from("organizations")
      .insert({
        name: orgName,
        legal_name: orgName,
        gstin: cleanGstin,
        phone: phoneFormatted || "",
        email: cleanEmail,
        address: typeof address === "string" ? address.trim() : "",
        state_code: deriveStateCode(cleanGstin),
        is_primary_seller: false,
        created_by: newUser.user.id,
      })
      .select("id")
      .single();

    if (orgErr) {
      console.error("Partner organization creation error:", orgErr);
    } else if (partnerOrg?.id) {
      await adminClient.from("organization_memberships").insert({
        user_id: newUser.user.id,
        org_id: partnerOrg.id,
        role: "b2b_partner",
        is_active: true,
      });
    }

    // 5. Upsert profile (pending admin approval for special wholesale step_rate)
    await adminClient.from("profiles").upsert(
      {
        user_id: newUser.user.id,
        full_name: full_name || null,
        phone: phoneFormatted,
        email: cleanEmail,
        company_name: orgName,
        gstin: cleanGstin || null,
        registration_key_used: cleanKey,
        approval_status: "pending",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

    return jsonResponse({
      success: true,
      user: {
        id: newUser.user.id,
        email: newUser.user.email,
      },
      organizationId: partnerOrg?.id || null,
    });
  } catch (error) {
    console.error("register-partner error:", error);
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Unknown error" },
      500
    );
  }
});
