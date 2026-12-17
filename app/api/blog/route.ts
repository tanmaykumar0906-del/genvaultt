// app/api/blog/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { genericRouteError, forbidden, tooManyRequests, unauthorized } from "@/lib/security/errors";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { readJsonWithLimit } from "@/lib/security/request";
import { blogCreateSchema } from "@/lib/validation/blog";

export async function GET(req: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit({
      req,
      prefix: "public-blog",
      max: Number(process.env.RATE_LIMIT_PUBLIC_MAX ?? 120),
      windowSeconds: Number(process.env.RATE_LIMIT_PUBLIC_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many blog requests. Please try again later.", rateLimit.retryAfter);

    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category");
    const supabase = await createClient();
    let query = supabase
      .from("blog_posts")
      .select("*, category:blog_categories(name,slug)")
      .order("published_at", { ascending: false, nullsFirst: false });

    if (category && category.length <= 80) query = query.eq("blog_categories.slug", category);

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: "Unable to load blog posts." }, { status: 400 });
    return NextResponse.json({ posts: data });
  } catch (error) {
    return genericRouteError("blog list failed", error, "Unable to load blog posts.");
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
      key: `admin-blog-create:${user.id}`,
      prefix: "admin-blog",
      max: Number(process.env.RATE_LIMIT_ADMIN_MAX ?? 60),
      windowSeconds: Number(process.env.RATE_LIMIT_ADMIN_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many blog updates. Please try again later.", rateLimit.retryAfter);

    const json = await readJsonWithLimit(req, blogCreateSchema);
    if (!json.ok) return NextResponse.json({ error: "Invalid request." }, { status: Number((json as any).status ?? 400) });

    const payload = {
      ...json.data,
      author_id: user.id,
      published_at: json.data.status === "published" ? new Date().toISOString() : null,
    };

    const { data, error } = await supabase.from("blog_posts").insert(payload).select().single();
    if (error) return NextResponse.json({ error: "Unable to create the blog post." }, { status: 400 });
    return NextResponse.json({ post: data }, { status: 201 });
  } catch (error) {
    return genericRouteError("blog create failed", error, "Unable to create the blog post.");
  }
}
