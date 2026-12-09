import { NextResponse, type NextRequest } from "next/server";
import { forwardContext } from "@/lib/server/backend";
import { needsRefresh, refreshTokens } from "@/lib/server/refresh";
import { serverEnv } from "@/lib/server/env";
import { SESSION_COOKIE, clearedSessionCookie, readSession, sessionCookie } from "@/lib/server/session";

/**
 * Runs before every page:
 *  1. a per-request nonce and a strict Content-Security-Policy;
 *  2. application pages require a session cookie (the backend still authorizes every call);
 *  3. the access token is refreshed HERE when close to expiry, because rendering cannot set cookies and a refresh
 *     whose new token is not stored would make the next refresh a replay (the backend then revokes the session).
 */
export async function proxy(req: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}'`,
    // Inline style attributes (positioning in charts, computed sizes) cannot carry a nonce; they cannot run code.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  // HSTS only when the public origin is HTTPS (same switch as the __Host- cookies): over plain-HTTP development it
  // would be ignored at best, and pinning localhost to HTTPS at worst.
  const hsts = serverEnv().secureCookies ? "max-age=63072000; includeSubDomains" : null;
  const secure = (r: NextResponse) => {
    r.headers.set("Content-Security-Policy", csp);
    if (hsts) r.headers.set("Strict-Transport-Security", hsts);
    return r;
  };

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const path = req.nextUrl.pathname;
  const isApp = path === "/app" || path.startsWith("/app/");
  const raw = req.cookies.get(SESSION_COOKIE())?.value;
  let session = readSession(raw);

  if (isApp && !session) {
    const login = new URL("/login", req.url);
    login.searchParams.set("next", path + req.nextUrl.search);
    const r = secure(NextResponse.redirect(login));
    if (raw) r.cookies.set(clearedSessionCookie().name, "", clearedSessionCookie().options);
    return r;
  }

  let setCookie: ReturnType<typeof sessionCookie> | null = null;
  if (session && needsRefresh(session)) {
    try {
      session = await refreshTokens(session, forwardContext(req.headers));
      setCookie = session ? sessionCookie(session) : clearedSessionCookie();
      if (!session && isApp) {
        const login = new URL("/login", req.url);
        login.searchParams.set("next", path + req.nextUrl.search);
        login.searchParams.set("reason", "expired");
        const r = secure(NextResponse.redirect(login));
        r.cookies.set(setCookie.name, setCookie.value, setCookie.options);
        return r;
      }
    } catch {
      // Backend unreachable: render anyway; the page's own calls will report the outage.
    }
  }

  const res = secure(NextResponse.next({ request: { headers: requestHeaders } }));
  if (setCookie) res.cookies.set(setCookie.name, setCookie.value, setCookie.options);
  return res;
}

export const config = {
  matcher: [
    {
      source: "/((?!bff/|_next/static|_next/image|brand/|icon.svg|favicon.ico|robots.txt).*)",
      missing: [{ type: "header", key: "next-router-prefetch" }],
    },
  ],
};
