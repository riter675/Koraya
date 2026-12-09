import { NextResponse, type NextRequest } from "next/server";
import { backendFetch, backendHeaders, forwardContext } from "@/lib/server/backend";
import { isSameOriginMutation } from "@/lib/server/csrf";
import { refreshTokens, needsRefresh } from "@/lib/server/refresh";
import { problem, withCookies } from "@/lib/server/respond";
import { SESSION_COOKIE, clearedSessionCookie, readSession, sessionCookie, type CookieSpec, type SessionTokens } from "@/lib/server/session";

/**
 * Same-origin proxy to the backend API (`/bff/api/v1/**` → `/api/v1/**`), adding the bearer token from the sealed
 * cookie. Token-issuing endpoints are not reachable here (dedicated handlers keep tokens server-side).
 */
const NOT_PROXIED = /^v1\/auth\/(login|mfa\/verify|refresh|logout)$/;
/** Reachable without a session (anti-enumeration endpoints of the backend). */
const PUBLIC = /^v1\/auth\/(register|email\/verify|email\/verify\/resend|password\/reset|password\/reset\/confirm)$/;
const SEGMENT = /^[A-Za-z0-9._~-]+$/;
const MAX_BODY = 12 * 1024 * 1024; // backend accepts 10 MB files + multipart overhead
const FORWARDED_REQUEST_HEADERS = ["content-type", "accept", "if-match", "if-none-match", "idempotency-key"];
const RELAYED_RESPONSE_HEADERS = ["content-type", "content-disposition", "etag", "retry-after", "x-request-id", "location", "idempotent-replayed"];

type Ctx = { params: Promise<{ path: string[] }> };

async function handle(req: NextRequest, { params }: Ctx): Promise<Response> {
  const fwd = forwardContext(req.headers);
  const { path } = await params;
  if (!path.every((s) => SEGMENT.test(s) && s !== "." && s !== "..")) return problem(400, "MALFORMED_REQUEST", "Chemin invalide", fwd.requestId);
  const sub = path.join("/");
  if (!sub.startsWith("v1/") || NOT_PROXIED.test(sub)) return problem(404, "ROUTE_NOT_PROXIED", "Ressource introuvable", fwd.requestId);
  if (!isSameOriginMutation(req)) return problem(403, "CSRF_REJECTED", "Requête refusée", fwd.requestId);

  let session = readSession(req.cookies.get(SESSION_COOKIE())?.value);
  const isPublic = PUBLIC.test(sub);
  if (!session && !isPublic) return problem(401, "SESSION_EXPIRED", "Votre session a expiré, reconnectez-vous", fwd.requestId);

  let body: ArrayBuffer | undefined;
  if (!["GET", "HEAD"].includes(req.method)) {
    const declared = Number(req.headers.get("content-length") ?? "0");
    if (declared > MAX_BODY) return problem(413, "PAYLOAD_TOO_LARGE", "Fichier trop volumineux (10 Mo maximum)", fwd.requestId);
    body = await req.arrayBuffer();
    if (body.byteLength > MAX_BODY) return problem(413, "PAYLOAD_TOO_LARGE", "Fichier trop volumineux (10 Mo maximum)", fwd.requestId);
  }

  const cookies: CookieSpec[] = [];
  let refreshed = false;
  const refresh = async (s: SessionTokens): Promise<SessionTokens | null> => {
    refreshed = true;
    const next = await refreshTokens(s, fwd);
    cookies.push(next ? sessionCookie(next) : clearedSessionCookie());
    return next;
  };
  if (session && needsRefresh(session)) {
    session = await refresh(session);
    if (!session && !isPublic) return withCookies(problem(401, "SESSION_EXPIRED", "Votre session a expiré, reconnectez-vous", fwd.requestId), ...cookies);
  }

  const call = (s: SessionTokens | null) => {
    const extra = new Headers();
    for (const h of FORWARDED_REQUEST_HEADERS) {
      const v = req.headers.get(h);
      if (v) extra.set(h, v);
    }
    return backendFetch(`/api/${sub}${req.nextUrl.search}`, {
      method: req.method,
      headers: backendHeaders(fwd, s?.accessToken, extra),
      body,
      timeoutMs: sub.endsWith("/export") || sub.endsWith("/imports") ? 120_000 : 30_000,
    });
  };

  let res: Response;
  try {
    res = await call(session);
    if (res.status === 401 && session && !refreshed) {
      session = await refresh(session);
      if (session) res = await call(session);
    }
  } catch {
    return withCookies(problem(502, "BACKEND_UNAVAILABLE", "Le service est momentanément indisponible", fwd.requestId), ...cookies);
  }

  if (res.status === 401 && !isPublic && !cookies.some((c) => c.value === "")) cookies.push(clearedSessionCookie());
  // Account closure ends every session server-side: drop the cookie with it.
  if (sub === "v1/me/close" && res.ok) cookies.push(clearedSessionCookie());

  const headers = new Headers({ "Cache-Control": "no-store" });
  for (const h of RELAYED_RESPONSE_HEADERS) {
    const v = res.headers.get(h);
    if (v) headers.set(h, v);
  }
  if (!headers.has("x-request-id")) headers.set("x-request-id", fwd.requestId);
  return withCookies(new NextResponse(res.body, { status: res.status, headers }), ...cookies);
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const dynamic = "force-dynamic";
