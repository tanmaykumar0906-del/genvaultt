// app/api/auth/signup/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { tooManyRequests, genericRouteError } from "@/lib/security/errors";
import { enforceRateLimit, getAuthBackoffSeconds, clearAuthBackoff } from "@/lib/security/rate-limit";
import { getClientIp, normalizeEmail, readJsonWithLimit } from "@/lib/security/request";
import { signupSchema } from "@/lib/validation/auth";

export async function POST(req: NextRequest) {
  try {
    const ipLimit = await enforceRateLimit({
      req,
      prefix: "auth-signup-ip",
      max: Number(process.env.RATE_LIMIT_AUTH_IP_MAX ?? 6),
      windowSeconds: Number(process.env.RATE_LIMIT_AUTH_IP_WINDOW_SECONDS ?? 900),
    });
    if (!ipLimit.ok) return tooManyRequests("Too many signup attempts. Please try again later.", ipLimit.retryAfter);

    const json = await readJsonWithLimit(req, signupSchema);
    if (!json.ok) {
      return NextResponse.json({ error: "Invalid request." }, { status: Number((json as any).status ?? 400) });
    }

    const email = normalizeEmail(json.data.email);
    const ip = getClientIp(req);
    const backoff = await getAuthBackoffSeconds({
      key: `signup:${ip}:${email}`,
      baseSeconds: Number(process.env.RATE_LIMIT_AUTH_BACKOFF_BASE_SECONDS ?? 10),
      maxSeconds: Number(process.env.RATE_LIMIT_AUTH_BACKOFF_MAX_SECONDS ?? 300),
      ttlSeconds: Number(process.env.RATE_LIMIT_AUTH_IP_WINDOW_SECONDS ?? 900),
    });
    if (backoff > 0) return tooManyRequests("Too many signup attempts. Please try again later.", backoff);

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password: json.data.password,
      options: { data: { full_name: json.data.full_name ?? "" } },
    });

    if (error) {
      await getAuthBackoffSeconds({
        key: `signup:${ip}:${email}`,
        baseSeconds: Number(process.env.RATE_LIMIT_AUTH_BACKOFF_BASE_SECONDS ?? 10),
        maxSeconds: Number(process.env.RATE_LIMIT_AUTH_BACKOFF_MAX_SECONDS ?? 300),
        ttlSeconds: Number(process.env.RATE_LIMIT_AUTH_IP_WINDOW_SECONDS ?? 900),
      });
      return NextResponse.json({ error: "Unable to create the account." }, { status: 400 });
    }

    await clearAuthBackoff({ key: `signup:${ip}:${email}` });
    return NextResponse.json({ user: data.user }, { status: 201 });
  } catch (error) {
    return genericRouteError("signup failed", error, "Unable to create the account.");
  }
}
