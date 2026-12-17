import { NextRequest } from "next/server";
import { ZodType } from "zod";

const DEFAULT_JSON_LIMIT_BYTES = 1_000_000;
const DEFAULT_FORM_LIMIT_BYTES = 5 * 1024 * 1024;

export function getClientIp(req: NextRequest) {
  const forwardedFor = req.headers.get("x-forwarded-for");
  if (forwardedFor) return forwardedFor.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip") || "unknown";
}

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

export async function readJsonWithLimit<T>(req: NextRequest, schema?: ZodType<T>, limitBytes = DEFAULT_JSON_LIMIT_BYTES): Promise<{ data: T; ok: true } | { data: null; ok: false; status: number; error: string }> {
  const text = await req.text();
  if (Buffer.byteLength(text, "utf8") > limitBytes) {
    return { data: null, ok: false, status: 413, error: "Payload too large." };
  }

  if (!text.trim()) {
    return { data: null, ok: false, status: 400, error: "Invalid request." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { data: null, ok: false, status: 400, error: "Invalid request." };
  }

  if (!schema) {
    return { data: parsed as T, ok: true };
  }

  const result = schema.safeParse(parsed);
  if (!result.success) {
    return { data: null, ok: false, status: 400, error: "Invalid request." };
  }

  return { data: result.data, ok: true };
}

export async function readFormDataWithLimit(req: NextRequest, limitBytes = DEFAULT_FORM_LIMIT_BYTES) {
  const contentLength = req.headers.get("content-length");
  if (contentLength && Number(contentLength) > limitBytes) {
    return { ok: false as const, status: 413, error: "Payload too large." };
  }

  const formData = await req.formData();
  return { ok: true as const, formData };
}

export function isValidUuid(value: string | null | undefined) {
  if (!value) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
