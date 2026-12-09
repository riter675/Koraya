import "server-only";
import { serverEnv } from "./env";
import { seal, unseal } from "./seal";

/** Backend tokens, kept server-side inside a sealed HttpOnly cookie. Never serialized to the browser. */
export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  /** Epoch ms when the access token expires (backend: 15 min). */
  accessExpiresAt: number;
  sessionId?: string;
}

interface MfaPending {
  mfaToken: string;
  expiresAt: number;
}

export const SESSION_COOKIE = () => (serverEnv().secureCookies ? "__Host-koraya-session" : "koraya-session");
export const MFA_COOKIE = () => (serverEnv().secureCookies ? "__Host-koraya-mfa" : "koraya-mfa");
/** Refresh tokens live longer than this cookie would need; the backend remains the authority on expiry. */
const SESSION_MAX_AGE_S = 60 * 60 * 24 * 14;

export interface CookieSpec {
  name: string;
  value: string;
  options: { httpOnly: true; secure: boolean; sameSite: "strict" | "lax"; path: "/"; maxAge: number };
}

function spec(name: string, value: string, maxAge: number, sameSite: "strict" | "lax" = "strict"): CookieSpec {
  return { name, value, options: { httpOnly: true, secure: serverEnv().secureCookies, sameSite, path: "/", maxAge } };
}

export function readSession(raw: string | undefined): SessionTokens | null {
  const s = unseal<SessionTokens>(raw, serverEnv().sessionKey);
  return s && typeof s.accessToken === "string" && typeof s.refreshToken === "string" ? s : null;
}

/**
 * SameSite=Lax (not Strict) for the session cookie: links from the backend's emails (invitation acceptance)
 * must arrive signed in. CSRF on mutations is handled separately (Origin check + custom header).
 */
export function sessionCookie(tokens: SessionTokens): CookieSpec {
  return spec(SESSION_COOKIE(), seal(tokens, serverEnv().sessionKey), SESSION_MAX_AGE_S, "lax");
}

export function clearedSessionCookie(): CookieSpec {
  return spec(SESSION_COOKIE(), "", 0, "lax");
}

export function readMfa(raw: string | undefined): MfaPending | null {
  const m = unseal<MfaPending>(raw, serverEnv().sessionKey);
  return m && m.expiresAt > Date.now() ? m : null;
}

export function mfaCookie(pending: MfaPending): CookieSpec {
  const maxAge = Math.max(1, Math.floor((pending.expiresAt - Date.now()) / 1000));
  return spec(MFA_COOKIE(), seal(pending, serverEnv().sessionKey), maxAge);
}

export function clearedMfaCookie(): CookieSpec {
  return spec(MFA_COOKIE(), "", 0);
}

/** Converts the backend token response into the sealed form. */
export function tokensFrom(body: { accessToken?: string | null; refreshToken?: string | null; expiresIn?: number | null; sessionId?: string | null }): SessionTokens {
  if (!body.accessToken || !body.refreshToken) throw new Error("Token response without tokens");
  return {
    accessToken: body.accessToken,
    refreshToken: body.refreshToken,
    accessExpiresAt: Date.now() + Math.max(0, (body.expiresIn ?? 900) - 5) * 1000,
    sessionId: body.sessionId ?? undefined,
  };
}
