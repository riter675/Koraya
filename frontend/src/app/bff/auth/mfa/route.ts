import { NextResponse, type NextRequest } from "next/server";
import { backendJson, forwardContext } from "@/lib/server/backend";
import { isSameOriginMutation } from "@/lib/server/csrf";
import { passThrough, problem, withCookies } from "@/lib/server/respond";
import { MFA_COOKIE, clearedMfaCookie, readMfa, sessionCookie, tokensFrom } from "@/lib/server/session";

/** Second factor: the challenge token comes from the sealed cookie set at login, never from the browser. */
export async function POST(req: NextRequest) {
  const ctx = forwardContext(req.headers);
  if (!isSameOriginMutation(req)) return problem(403, "CSRF_REJECTED", "Requête refusée", ctx.requestId);
  const pending = readMfa(req.cookies.get(MFA_COOKIE())?.value);
  if (!pending) return problem(401, "MFA_CHALLENGE_EXPIRED", "La vérification a expiré, reconnectez-vous", ctx.requestId);
  let body: { code?: unknown; recoveryCode?: unknown };
  try { body = await req.json(); } catch { return problem(400, "MALFORMED_REQUEST", "Requête invalide", ctx.requestId); }
  const payload = typeof body.recoveryCode === "string" && body.recoveryCode
    ? { mfaToken: pending.mfaToken, recoveryCode: body.recoveryCode }
    : { mfaToken: pending.mfaToken, code: body.code };
  const r = await backendJson<{ status: string; accessToken?: string; refreshToken?: string; expiresIn?: number; sessionId?: string }>(
    "/api/v1/auth/mfa/verify", ctx, payload,
  );
  // A 200 body may carry tokens: never relay it, even if it cannot be interpreted.
  if (r.status === 200 && (!r.data || !r.data.status)) return problem(502, "UNEXPECTED_RESPONSE", "Réponse inattendue du serveur", ctx.requestId);
  if (r.status !== 200 || !r.data || r.data.status !== "AUTHENTICATED") return passThrough(r.status, r.raw, r.contentType);
  return withCookies(NextResponse.json({ status: "AUTHENTICATED" }), sessionCookie(tokensFrom(r.data)), clearedMfaCookie());
}
