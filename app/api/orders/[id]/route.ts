// app/api/orders/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { genericRouteError, forbidden, tooManyRequests, unauthorized } from "@/lib/security/errors";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { readJsonWithLimit } from "@/lib/security/request";
import { orderStatusSchema } from "@/lib/validation/orders";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const rateLimit = await enforceRateLimit({
      req,
      prefix: "user-orders",
      max: Number(process.env.RATE_LIMIT_USER_MAX ?? 60),
      windowSeconds: Number(process.env.RATE_LIMIT_USER_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many order requests. Please try again later.", rateLimit.retryAfter);

    const { id } = await params;
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return unauthorized();

    const { data, error } = await supabase.from("orders").select("*, items:order_items(*)").eq("id", id).single();
    if (error) return NextResponse.json({ error: "Unable to load the order." }, { status: 404 });
    if (data.user_id !== user.id) {
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
      if (profile?.role !== "admin") return forbidden();
    }
    return NextResponse.json({ order: data });
  } catch (error) {
    return genericRouteError("order detail failed", error, "Unable to load the order.");
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const rateLimit = await enforceRateLimit({
      req,
      prefix: "admin-orders",
      max: Number(process.env.RATE_LIMIT_ADMIN_MAX ?? 60),
      windowSeconds: Number(process.env.RATE_LIMIT_ADMIN_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many order updates. Please try again later.", rateLimit.retryAfter);

    const { id } = await params;
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return unauthorized();

    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "admin") return forbidden();

    const orderUpdateSchema = z.object({ status: orderStatusSchema }).strict();
    const json = await readJsonWithLimit(req, orderUpdateSchema);
    if (!json.ok) return NextResponse.json({ error: "Invalid request." }, { status: Number((json as any).status ?? 400) });

    const { data, error } = await supabase.from("orders").update({ status: json.data.status }).eq("id", id).select().single();
    if (error) return NextResponse.json({ error: "Unable to update the order." }, { status: 400 });
    return NextResponse.json({ order: data });
  } catch (error) {
    return genericRouteError("order update failed", error, "Unable to update the order.");
  }
}

