// app/api/wishlist/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { genericRouteError, tooManyRequests, unauthorized } from "@/lib/security/errors";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { readJsonWithLimit } from "@/lib/security/request";
import { wishlistItemSchema, wishlistDeleteSchema } from "@/lib/validation/wishlist";

export async function GET(req: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit({
      req,
      key: "wishlist-get",
      prefix: "user-wishlist",
      max: Number(process.env.RATE_LIMIT_USER_MAX ?? 60),
      windowSeconds: Number(process.env.RATE_LIMIT_USER_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many wishlist requests. Please try again later.", rateLimit.retryAfter);

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return unauthorized();

    const { data, error } = await supabase
      .from("wishlist_items")
      .select("product_id, created_at, product:products(*)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) return NextResponse.json({ error: "Unable to load the wishlist." }, { status: 400 });
    return NextResponse.json({ wishlist: data });
  } catch (error) {
    return genericRouteError("wishlist read failed", error, "Unable to load the wishlist.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit({
      req,
      prefix: "user-wishlist",
      max: Number(process.env.RATE_LIMIT_USER_MAX ?? 60),
      windowSeconds: Number(process.env.RATE_LIMIT_USER_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many wishlist updates. Please try again later.", rateLimit.retryAfter);

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return unauthorized();

    const json = await readJsonWithLimit(req, wishlistItemSchema);
    if (!json.ok) return NextResponse.json({ error: "Invalid request." }, { status: Number((json as any).status ?? 400) });

    const { error } = await supabase.from("wishlist_items").upsert({ user_id: user.id, product_id: json.data.product_id });
    if (error) return NextResponse.json({ error: "Unable to add the product to the wishlist." }, { status: 400 });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return genericRouteError("wishlist add failed", error, "Unable to add the product to the wishlist.");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit({
      req,
      prefix: "user-wishlist",
      max: Number(process.env.RATE_LIMIT_USER_MAX ?? 60),
      windowSeconds: Number(process.env.RATE_LIMIT_USER_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many wishlist updates. Please try again later.", rateLimit.retryAfter);

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return unauthorized();

    const json = await readJsonWithLimit(req, wishlistDeleteSchema);
    if (!json.ok) return NextResponse.json({ error: "Invalid request." }, { status: Number((json as any).status ?? 400) });

    const { error } = await supabase
      .from("wishlist_items")
      .delete()
      .eq("user_id", user.id)
      .eq("product_id", json.data.product_id);

    if (error) return NextResponse.json({ error: "Unable to remove the product from the wishlist." }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return genericRouteError("wishlist remove failed", error, "Unable to remove the product from the wishlist.");
  }
}
