import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { tooManyRequests, genericRouteError } from "@/lib/security/errors";

// Vercel supplies x-vercel-ip-country in production. The storefront falls
// back to the browser locale/timezone when running locally.
export async function GET(request: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit({
      req: request,
      prefix: "public-currency",
      max: Number(process.env.RATE_LIMIT_PUBLIC_MAX ?? 120),
      windowSeconds: Number(process.env.RATE_LIMIT_PUBLIC_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many requests. Please try again later.", rateLimit.retryAfter);

    const country = request.headers.get("x-vercel-ip-country");
    return NextResponse.json({ country, currency: country ? (country === "IN" ? "INR" : "USD") : null });
  } catch (error) {
    return genericRouteError("currency lookup failed", error, "Unable to load currency data.");
  }
}
