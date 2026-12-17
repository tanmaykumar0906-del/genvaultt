// app/api/auth/reset-password/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { tooManyRequests, genericRouteError } from "@/lib/security/errors";
import { enforceRateLimit, getAuthBackoffSeconds, clearAuthBackoff } from "@/lib/security/rate-limit";
import { getClientIp, normalizeEmail, readJsonWithLimit } from "@/lib/security/request";
import { resetPasswordSchema } from "@/lib/validation/auth";

export async function POST(req: NextRequest) {
  try {
    const ipLimit = await enforceRateLimit({
      req,
      prefix: "auth-reset-ip",
      max: Number(process.env.RATE_LIMIT_AUTH_IP_MAX ?? 5),
      windowSeconds: Number(process.env.RATE_LIMIT_AUTH_IP_WINDOW_SECONDS ?? 900),
    });
    if (!ipLimit.ok) return tooManyRequests("Too many password reset attempts. Please try again later.", ipLimit.retryAfter);

    const json = await readJsonWithLimit(req, resetPasswordSchema);
    if (!json.ok) {
      return NextResponse.json({ error: "Invalid request." }, { status: Number((json as any).status ?? 400) });
    }

    const email = normalizeEmail(json.data.email);
    const key = `reset:${email}`;
    const accountLimit = await enforceRateLimit({
      key,
      prefix: "auth-reset-account",
      max: Number(process.env.RATE_LIMIT_AUTH_ACCOUNT_MAX ?? 4),
      windowSeconds: Number(process.env.RATE_LIMIT_AUTH_ACCOUNT_WINDOW_SECONDS ?? 900),
    });
    if (!accountLimit.ok) return tooManyRequests("Too many password reset attempts. Please try again later.", accountLimit.retryAfter);

    const backoff = await getAuthBackoffSeconds({
      key,
      baseSeconds: Number(process.env.RATE_LIMIT_AUTH_BACKOFF_BASE_SECONDS ?? 10),
      maxSeconds: Number(process.env.RATE_LIMIT_AUTH_BACKOFF_MAX_SECONDS ?? 300),
      ttlSeconds: Number(process.env.RATE_LIMIT_AUTH_ACCOUNT_WINDOW_SECONDS ?? 900),
    });
    if (backoff > 0) return tooManyRequests("Too many password reset attempts. Please try again later.", backoff);

    const supabase = await createClient();
    const redirectTo = process.env.NEXT_PUBLIC_SITE_URL ? `${process.env.NEXT_PUBLIC_SITE_URL}/reset-password/confirm` : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(email, redirectTo ? { redirectTo } : undefined);

    if (error) {
      await getAuthBackoffSeconds({
        key,
        baseSeconds: Number(process.env.RATE_LIMIT_AUTH_BACKOFF_BASE_SECONDS ?? 10),
        maxSeconds: Number(process.env.RATE_LIMIT_AUTH_BACKOFF_MAX_SECONDS ?? 300),
        ttlSeconds: Number(process.env.RATE_LIMIT_AUTH_ACCOUNT_WINDOW_SECONDS ?? 900),
      });
      return NextResponse.json({ ok: true });
    }

    await clearAuthBackoff({ key });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return genericRouteError("reset-password failed", error, "Unable to complete this request.");
  }
}
