import { NextResponse } from "next/server";
import type { ZodError } from "zod";

const INVALID_REQUEST = "Invalid request.";

export function logApiError(context: string, error: unknown) {
  console.error(`[API] ${context}`, error);
}

export function badRequest(message = INVALID_REQUEST) {
  return NextResponse.json({ error: message }, { status: 400 });
}

export function unauthorized(message = "Unauthorized") {
  return NextResponse.json({ error: message }, { status: 401 });
}

export function forbidden(message = "Forbidden") {
  return NextResponse.json({ error: message }, { status: 403 });
}

export function notFound(message = "Not found") {
  return NextResponse.json({ error: message }, { status: 404 });
}

export function unprocessable(message = INVALID_REQUEST) {
  return NextResponse.json({ error: message }, { status: 422 });
}

export function tooManyRequests(message = "Too many requests.", retryAfter?: number) {
  const headers = retryAfter ? { "Retry-After": String(retryAfter) } : undefined;
  return NextResponse.json({ error: message }, { status: 429, headers });
}

export function internalServerError(message = "Unable to complete this request.") {
  return NextResponse.json({ error: message }, { status: 500 });
}

export function validationError(error: ZodError, message = INVALID_REQUEST) {
  logApiError("validation failed", error.issues);
  return NextResponse.json({ error: message }, { status: 400 });
}

export function genericRouteError(context: string, error: unknown, fallback = "Unable to complete this request.") {
  logApiError(context, error);
  return internalServerError(fallback);
}
