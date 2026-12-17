// app/api/auth/login/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { tooManyRequests, unauthorized, genericRouteError } from "@/lib/security/errors";
import { enforceRateLimit, getAuthBackoffSeconds, clearAuthBackoff } from "@/lib/security/rate-limit";
import { getClientIp, normalizeEmail, readJsonWithLimit } from "@/lib/security/request";
import { loginSchema } from "@/lib/validation/auth";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const ipLimit = await enforceRateLimit({
      req,
      prefix: "auth-login-ip",
      max: Number(process.env.RATE_LIMIT_AUTH_IP_MAX ?? 10),
      windowSeconds: Number(process.env.RATE_LIMIT_AUTH_IP_WINDOW_SECONDS ?? 900),
    });
    if (!ipLimit.ok) return tooManyRequests("Too many login attempts. Please try again later.", ipLimit.retryAfter);

    const json = await readJsonWithLimit(req, loginSchema);
    if (!json.ok) {
      return NextResponse.json({ error: "Invalid request." }, { status: Number((json as any).status ?? 400) });
    }

    const email = normalizeEmail(json.data.email);
    const accountKey = `login:${email}`;
    const accountLimit = await enforceRateLimit({
      key: accountKey,
      prefix: "auth-login-account",
      max: Number(process.env.RATE_LIMIT_AUTH_ACCOUNT_MAX ?? 8),
      windowSeconds: Number(process.env.RATE_LIMIT_AUTH_ACCOUNT_WINDOW_SECONDS ?? 900),
    });
    if (!accountLimit.ok) return tooManyRequests("Too many login attempts. Please try again later.", accountLimit.retryAfter);

    const backoff = await getAuthBackoffSeconds({
      key: accountKey,
      baseSeconds: Number(process.env.RATE_LIMIT_AUTH_BACKOFF_BASE_SECONDS ?? 5),
      maxSeconds: Number(process.env.RATE_LIMIT_AUTH_BACKOFF_MAX_SECONDS ?? 300),
      ttlSeconds: Number(process.env.RATE_LIMIT_AUTH_IP_WINDOW_SECONDS ?? 900),
    });
    if (backoff > 0) return tooManyRequests("Too many login attempts. Please try again later.", backoff);

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: json.data.password });
    if (error) {
      await getAuthBackoffSeconds({
        key: accountKey,
        baseSeconds: Number(process.env.RATE_LIMIT_AUTH_BACKOFF_BASE_SECONDS ?? 5),
        maxSeconds: Number(process.env.RATE_LIMIT_AUTH_BACKOFF_MAX_SECONDS ?? 300),
        ttlSeconds: Number(process.env.RATE_LIMIT_AUTH_IP_WINDOW_SECONDS ?? 900),
      });
      return unauthorized("Invalid email or password.");
    }

    await clearAuthBackoff({ key: accountKey });
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, full_name")
      .eq("id", data.user.id)
      .single();

    return NextResponse.json({ user: data.user, role: profile?.role ?? "customer" });
  } catch (error) {
    return genericRouteError("login failed", error, "Invalid email or password.");
  }
}
