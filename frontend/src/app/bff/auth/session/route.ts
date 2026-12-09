import { NextResponse, type NextRequest } from "next/server";
import { backendFetch, backendHeaders, forwardContext } from "@/lib/server/backend";
import { needsRefresh, refreshTokens } from "@/lib/server/refresh";
import { withCookies } from "@/lib/server/respond";
import { MFA_COOKIE, SESSION_COOKIE, clearedSessionCookie, readMfa, readSession, sessionCookie, type CookieSpec } from "@/lib/server/session";

/** Who is signed in. Answers 200 in every case so the UI can branch without an error path. */
export async function GET(req: NextRequest) {
  const fwd = forwardContext(req.headers);
  const mfaPending = readMfa(req.cookies.get(MFA_COOKIE())?.value) !== null;
  let session = readSession(req.cookies.get(SESSION_COOKIE())?.value);
  const cookies: CookieSpec[] = [];
  if (session && needsRefresh(session)) {
    try {
      session = await refreshTokens(session, fwd);
      cookies.push(session ? sessionCookie(session) : clearedSessionCookie());
    } catch {
      return withCookies(NextResponse.json({ authenticated: false, mfaPending, unavailable: true }));
    }
  }
  if (!session) return withCookies(NextResponse.json({ authenticated: false, mfaPending }), ...cookies);
  try {
    const me = await backendFetch("/api/v1/me", { headers: backendHeaders(fwd, session.accessToken), timeoutMs: 10_000 });
    if (me.status === 401) return withCookies(NextResponse.json({ authenticated: false, mfaPending }), ...cookies, clearedSessionCookie());
    if (!me.ok) return withCookies(NextResponse.json({ authenticated: true, user: null, unavailable: true }), ...cookies);
    return withCookies(NextResponse.json({ authenticated: true, user: await me.json() }), ...cookies);
  } catch {
    return withCookies(NextResponse.json({ authenticated: true, user: null, unavailable: true }), ...cookies);
  }
}

export const dynamic = "force-dynamic";
