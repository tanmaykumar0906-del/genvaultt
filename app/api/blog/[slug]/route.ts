// app/api/blog/[slug]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { genericRouteError, forbidden, tooManyRequests, unauthorized } from "@/lib/security/errors";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { readJsonWithLimit } from "@/lib/security/request";
import { blogPatchSchema } from "@/lib/validation/blog";

async function requireAdmin(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, status: 401, error: "Unauthorized" };
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") return { ok: false as const, status: 403, error: "Forbidden" };
  return { ok: true as const };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    if (!slug || slug.length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug)) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("blog_posts")
      .select("*, category:blog_categories(name,slug)")
      .eq("slug", slug)
      .single();

    if (error) return NextResponse.json({ error: "Unable to load the blog post." }, { status: 404 });
    return NextResponse.json({ post: data });
  } catch (error) {
    return genericRouteError("blog detail query failed", error, "Unable to load the blog post.");
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const supabase = await createClient();
    const auth = await requireAdmin(supabase);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const rateLimit = await enforceRateLimit({
      req,
      key: `admin-blog-patch:${slug}`,
      prefix: "admin-blog",
      max: Number(process.env.RATE_LIMIT_ADMIN_MAX ?? 60),
      windowSeconds: Number(process.env.RATE_LIMIT_ADMIN_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many blog updates. Please try again later.", rateLimit.retryAfter);

    const json = await readJsonWithLimit(req, blogPatchSchema);
    if (!json.ok) return NextResponse.json({ error: "Invalid request." }, { status: Number((json as any).status ?? 400) });

    const payload: Record<string, unknown> = { ...json.data };
    if (payload.status === "published") payload.published_at = new Date().toISOString();

    const { data, error } = await supabase.from("blog_posts").update(payload).eq("slug", slug).select().single();
    if (error) return NextResponse.json({ error: "Unable to update the blog post." }, { status: 400 });
    return NextResponse.json({ post: data });
  } catch (error) {
    return genericRouteError("blog update failed", error, "Unable to update the blog post.");
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const supabase = await createClient();
    const auth = await requireAdmin(supabase);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const { error } = await supabase.from("blog_posts").delete().eq("slug", slug);
    if (error) return NextResponse.json({ error: "Unable to delete the blog post." }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return genericRouteError("blog delete failed", error, "Unable to delete the blog post.");
  }
}
