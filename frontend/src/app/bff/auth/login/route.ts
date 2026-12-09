import { NextResponse, type NextRequest } from "next/server";
import { backendJson, forwardContext } from "@/lib/server/backend";
import { isSameOriginMutation } from "@/lib/server/csrf";
import { passThrough, problem, withCookies } from "@/lib/server/respond";
import { clearedMfaCookie, mfaCookie, sessionCookie, tokensFrom } from "@/lib/server/session";

interface LoginResponse {
  status: "AUTHENTICATED" | "MFA_REQUIRED";
  accessToken?: string;
  refreshToken?: string;
  expiresIn?: number;
  sessionId?: string;
  mfaToken?: string;
  mfaTokenExpiresAt?: string;
}

/** Signs in. Tokens (and the MFA challenge token) stay server-side; the browser only learns the outcome. */
export async function POST(req: NextRequest) {
  const ctx = forwardContext(req.headers);
  if (!isSameOriginMutation(req)) return problem(403, "CSRF_REJECTED", "Requête refusée", ctx.requestId);
  let body: { email?: unknown; password?: unknown };
  try { body = await req.json(); } catch { return problem(400, "MALFORMED_REQUEST", "Requête invalide", ctx.requestId); }
  const r = await backendJson<LoginResponse>("/api/v1/auth/login", ctx, { email: body.email, password: body.password });
  // A 200 body may carry tokens: never relay it, even if it cannot be interpreted.
  if (r.status === 200 && (!r.data || !r.data.status)) return problem(502, "UNEXPECTED_RESPONSE", "Réponse inattendue du serveur", ctx.requestId);
  if (r.status !== 200 || !r.data) return passThrough(r.status, r.raw, r.contentType);
  if (r.data.status === "MFA_REQUIRED" && r.data.mfaToken) {
    const expiresAt = r.data.mfaTokenExpiresAt ? Date.parse(r.data.mfaTokenExpiresAt) : Date.now() + 5 * 60_000;
    return withCookies(NextResponse.json({ status: "MFA_REQUIRED", expiresAt: new Date(expiresAt).toISOString() }),
      mfaCookie({ mfaToken: r.data.mfaToken, expiresAt }));
  }
  return withCookies(NextResponse.json({ status: "AUTHENTICATED" }), sessionCookie(tokensFrom(r.data)), clearedMfaCookie());
}
