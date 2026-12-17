import { Redis } from "@upstash/redis";
import { Ratelimit } from "@upstash/ratelimit";
import { NextRequest } from "next/server";
import { getClientIp } from "@/lib/security/request";

const DEFAULT_PREFIX = "genvault";

export function getRateLimitEnabled() {
  return (process.env.RATE_LIMIT_ENABLED ?? "true").toLowerCase() !== "false";
}

function getPrefix() {
  return process.env.RATE_LIMIT_PREFIX || DEFAULT_PREFIX;
}

function getRedis() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || !getRateLimitEnabled()) return null;
  return new Redis({ url, token });
}

export async function enforceRateLimit({
  req,
  key,
  max,
  windowSeconds,
  prefix,
}: {
  req?: NextRequest;
  key?: string;
  max: number;
  windowSeconds: number;
  prefix: string;
}) {
  if (!getRateLimitEnabled()) return { ok: true as const };

  const redis = getRedis();
  if (!redis || !max || !windowSeconds) return { ok: true as const };

  const identifier = key ?? (req ? getClientIp(req) : "unknown");
  const ratelimit = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(max, `${windowSeconds}s`),
    analytics: false,
    prefix: `${getPrefix()}:${prefix}`,
  });

  const result = await ratelimit.limit(identifier);

  if (!result.success) {
    const retryAfter = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
    return { ok: false as const, retryAfter };
  }

  return { ok: true as const };
}

export async function getAuthBackoffSeconds({
  key,
  baseSeconds,
  maxSeconds,
  ttlSeconds,
}: {
  key: string;
  baseSeconds: number;
  maxSeconds: number;
  ttlSeconds: number;
}) {
  if (!getRateLimitEnabled()) return 0;

  const redis = getRedis();
  if (!redis || !baseSeconds || !maxSeconds || !ttlSeconds) return 0;

  const redisKey = `${getPrefix()}:auth-backoff:${key}`;
  const attempts = await redis.incr(redisKey);
  if (attempts === 1) {
    await redis.expire(redisKey, ttlSeconds);
  }

  const delay = Math.min(baseSeconds * 2 ** Math.max(0, attempts - 1), maxSeconds);
  return delay;
}

export async function clearAuthBackoff({ key }: { key: string }) {
  const redis = getRedis();
  if (!redis) return;
  await redis.del(`${getPrefix()}:auth-backoff:${key}`);
}
