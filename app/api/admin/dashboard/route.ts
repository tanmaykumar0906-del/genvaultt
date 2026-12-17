// app/api/admin/dashboard/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { genericRouteError, forbidden, tooManyRequests, unauthorized } from "@/lib/security/errors";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export async function GET(req: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit({
      req,
      key: "admin-dashboard",
      prefix: "admin-dashboard",
      max: Number(process.env.RATE_LIMIT_ADMIN_MAX ?? 60),
      windowSeconds: Number(process.env.RATE_LIMIT_ADMIN_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many dashboard requests. Please try again later.", rateLimit.retryAfter);

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return unauthorized();

    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "admin") return forbidden();

    const [{ count: productCount }, { count: liveCount }, { count: orderCount }, { count: customerCount }, { count: postCount }, { data: revenueRows }] =
      await Promise.all([
        supabase.from("products").select("*", { count: "exact", head: true }),
        supabase.from("products").select("*", { count: "exact", head: true }).eq("status", "live"),
        supabase.from("orders").select("*", { count: "exact", head: true }),
        supabase.from("profiles").select("*", { count: "exact", head: true }).eq("role", "customer"),
        supabase.from("blog_posts").select("*", { count: "exact", head: true }),
        supabase.from("orders").select("total_paise").in("status", ["paid", "packed", "shipped", "delivered"]),
      ]);

    const revenuePaise = (revenueRows ?? []).reduce((sum, o) => sum + (Number(o.total_paise) || 0), 0);

    return NextResponse.json({
      products: productCount ?? 0,
      liveProducts: liveCount ?? 0,
      orders: orderCount ?? 0,
      customers: customerCount ?? 0,
      blogPosts: postCount ?? 0,
      revenuePaise,
    });
  } catch (error) {
    return genericRouteError("admin dashboard failed", error, "Unable to load the dashboard.");
  }
}
