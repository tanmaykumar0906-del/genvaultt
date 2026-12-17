// app/api/auth/logout/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { tooManyRequests, genericRouteError } from "@/lib/security/errors";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export async function POST(req: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit({
      req,
      prefix: "auth-logout",
      max: Number(process.env.RATE_LIMIT_AUTH_IP_MAX ?? 20),
      windowSeconds: Number(process.env.RATE_LIMIT_AUTH_IP_WINDOW_SECONDS ?? 900),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many logout attempts. Please try again later.", rateLimit.retryAfter);

    const supabase = await createClient();
    await supabase.auth.signOut();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return genericRouteError("logout failed", error, "Unable to complete this request.");
  }
}
