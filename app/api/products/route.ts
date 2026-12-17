// app/api/products/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { genericRouteError, forbidden, unauthorized, tooManyRequests } from "@/lib/security/errors";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { readJsonWithLimit } from "@/lib/security/request";
import { productCreateSchema } from "@/lib/validation/products";

export async function GET(req: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit({
      req,
      prefix: "public-products",
      max: Number(process.env.RATE_LIMIT_PUBLIC_MAX ?? 120),
      windowSeconds: Number(process.env.RATE_LIMIT_PUBLIC_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many product requests. Please try again later.", rateLimit.retryAfter);

    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category");
    const collection = searchParams.get("collection");
    const tag = searchParams.get("tag");
    const featured = searchParams.get("featured");

    const supabase = await createClient();
    let query = supabase
      .from("products")
      .select("*, category:categories(name,slug), images:product_images(storage_path,position,alt_text)")
      .order("created_at", { ascending: false });

    if (category && category.length <= 80) query = query.eq("categories.slug", category);
    if (collection && collection.length <= 80) query = query.eq("collections.slug", collection);
    if (tag && tag.length <= 40) query = query.contains("tags", [tag]);
    if (featured === "true") query = query.eq("is_featured", true);

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: "Unable to load products." }, { status: 400 });
    return NextResponse.json({ products: data });
  } catch (error) {
    return genericRouteError("public products query failed", error, "Unable to load products.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return unauthorized();

    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "admin") return forbidden();

    const rateLimit = await enforceRateLimit({
      req,
      key: `admin-product-create:${user.id}`,
      prefix: "admin-products",
      max: Number(process.env.RATE_LIMIT_ADMIN_MAX ?? 60),
      windowSeconds: Number(process.env.RATE_LIMIT_ADMIN_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many product updates. Please try again later.", rateLimit.retryAfter);

    const json = await readJsonWithLimit(req, productCreateSchema);
    if (!json.ok) {
      return NextResponse.json({ error: "Invalid request." }, { status: Number((json as any).status ?? 400) });
    }

    const { data, error } = await supabase.from("products").insert(json.data).select().single();
    if (error) return NextResponse.json({ error: "Unable to create the product." }, { status: 400 });
    return NextResponse.json({ product: data }, { status: 201 });
  } catch (error) {
    return genericRouteError("product creation failed", error, "Unable to create the product.");
  }
}
