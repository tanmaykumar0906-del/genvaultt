// app/api/products/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { genericRouteError, forbidden, unauthorized, tooManyRequests } from "@/lib/security/errors";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { readJsonWithLimit } from "@/lib/security/request";
import { productIdSchema, productPatchSchema } from "@/lib/validation/products";

async function requireAdmin(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, status: 401, error: "Unauthorized" };
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") return { ok: false as const, status: 403, error: "Forbidden" };
  return { ok: true as const };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const parse = productIdSchema.safeParse({ id });
    if (!parse.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("products")
      .select("*, category:categories(name,slug), images:product_images(storage_path,position,alt_text)")
      .eq("id", id)
      .single();

    if (error) return NextResponse.json({ error: "Unable to load the product." }, { status: 404 });
    return NextResponse.json({ product: data });
  } catch (error) {
    return genericRouteError("product detail query failed", error, "Unable to load the product.");
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const parse = productIdSchema.safeParse({ id });
    if (!parse.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

    const supabase = await createClient();
    const auth = await requireAdmin(supabase);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const rateLimit = await enforceRateLimit({
      req,
      key: `admin-product-patch:${id}`,
      prefix: "admin-products",
      max: Number(process.env.RATE_LIMIT_ADMIN_MAX ?? 60),
      windowSeconds: Number(process.env.RATE_LIMIT_ADMIN_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many product updates. Please try again later.", rateLimit.retryAfter);

    const json = await readJsonWithLimit(req, productPatchSchema);
    if (!json.ok) return NextResponse.json({ error: "Invalid request." }, { status: Number((json as any).status ?? 400) });

    const { data, error } = await supabase.from("products").update(json.data).eq("id", id).select().single();
    if (error) return NextResponse.json({ error: "Unable to update the product." }, { status: 400 });
    return NextResponse.json({ product: data });
  } catch (error) {
    return genericRouteError("product update failed", error, "Unable to update the product.");
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const parse = productIdSchema.safeParse({ id });
    if (!parse.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

    const supabase = await createClient();
    const auth = await requireAdmin(supabase);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const { error } = await supabase.from("products").delete().eq("id", id);
    if (error) return NextResponse.json({ error: "Unable to delete the product." }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return genericRouteError("product delete failed", error, "Unable to delete the product.");
  }
}
