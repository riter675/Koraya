import "server-only";
import { randomUUID } from "node:crypto";
import { serverEnv } from "./env";

/** Headers the BFF derives from the browser request and passes to the backend. */
export interface ForwardContext {
  requestId: string;
  clientIp?: string;
  userAgent?: string;
}

const REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

export function forwardContext(headers: Headers): ForwardContext {
  const incoming = headers.get("x-request-id");
  const env = serverEnv();
  // Only trust X-Forwarded-For when this app is itself behind a trusted proxy; take the client (left-most) address.
  const xff = env.trustProxy ? headers.get("x-forwarded-for")?.split(",")[0]?.trim() : undefined;
  return {
    requestId: incoming && REQUEST_ID.test(incoming) ? incoming : randomUUID(),
    clientIp: xff && /^[0-9a-fA-F:.]{2,45}$/.test(xff) ? xff : undefined,
    userAgent: headers.get("user-agent")?.slice(0, 256) ?? undefined,
  };
}

export function backendHeaders(ctx: ForwardContext, accessToken?: string, extra?: HeadersInit): Headers {
  const h = new Headers(extra);
  h.set("X-Request-Id", ctx.requestId);
  if (ctx.clientIp) h.set("X-Forwarded-For", ctx.clientIp);
  if (ctx.userAgent) h.set("User-Agent", ctx.userAgent);
  if (accessToken) h.set("Authorization", `Bearer ${accessToken}`);
  h.set("Accept", h.get("Accept") ?? "application/json, application/problem+json");
  return h;
}

/** Fetch against the backend with a bounded time. Exports and uploads get a longer budget. */
export async function backendFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const { timeoutMs = 30_000, ...rest } = init;
  return fetch(`${serverEnv().apiUrl}${path}`, { ...rest, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
}

export async function backendJson<T>(path: string, ctx: ForwardContext, body: unknown, accessToken?: string): Promise<{ status: number; data: T | null; raw: string; contentType: string }> {
  const res = await backendFetch(path, {
    method: "POST",
    headers: backendHeaders(ctx, accessToken, { "Content-Type": "application/json" }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await res.text();
  const contentType = res.headers.get("content-type") ?? "";
  let data: T | null = null;
  if (raw && contentType.includes("json")) {
    try { data = JSON.parse(raw) as T; } catch { data = null; }
  }
  return { status: res.status, data, raw, contentType };
}
