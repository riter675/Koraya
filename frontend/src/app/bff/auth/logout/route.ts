import { NextResponse, type NextRequest } from "next/server";
import { backendFetch, backendHeaders, forwardContext } from "@/lib/server/backend";
import { isSameOriginMutation } from "@/lib/server/csrf";
import { problem, withCookies } from "@/lib/server/respond";
import { SESSION_COOKIE, clearedMfaCookie, clearedSessionCookie, readSession } from "@/lib/server/session";

/** Revokes the backend session (best effort) and always clears the cookies. */
export async function POST(req: NextRequest) {
  const ctx = forwardContext(req.headers);
  if (!isSameOriginMutation(req)) return problem(403, "CSRF_REJECTED", "Requête refusée", ctx.requestId);
  const session = readSession(req.cookies.get(SESSION_COOKIE())?.value);
  if (session) {
    try {
      await backendFetch("/api/v1/auth/logout", { method: "POST", headers: backendHeaders(ctx, session.accessToken), timeoutMs: 5_000 });
    } catch {
      // The cookie is cleared anyway; the backend session expires on its own.
    }
  }
  return withCookies(new NextResponse(null, { status: 204 }), clearedSessionCookie(), clearedMfaCookie());
}
