import "server-only";
import { NextResponse } from "next/server";
import type { CookieSpec } from "./session";

/** BFF-originated errors use the same RFC 9457 shape and stable codes as the backend. */
export function problem(status: number, code: string, detail: string, requestId?: string): NextResponse {
  return NextResponse.json(
    { type: "about:blank", title: detail, status, detail, code, traceId: requestId },
    { status, headers: { "Content-Type": "application/problem+json", "Cache-Control": "no-store" } },
  );
}

export function withCookies<T extends NextResponse>(res: T, ...cookies: CookieSpec[]): T {
  for (const c of cookies) res.cookies.set(c.name, c.value, c.options);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

/** Relays a backend error body unchanged (it never contains tokens: only token-free error and status bodies). */
export function passThrough(status: number, raw: string, contentType: string): NextResponse {
  return new NextResponse(raw || null, { status, headers: { "Content-Type": contentType || "application/problem+json", "Cache-Control": "no-store" } });
}
