import "server-only";
import { createHash } from "node:crypto";
import { backendJson, type ForwardContext } from "./backend";
import { tokensFrom, type SessionTokens } from "./session";

/**
 * The backend rotates refresh tokens and REVOKES THE WHOLE SESSION when a spent one is replayed. Browsers fire
 * parallel requests, so two of them can carry the same expiring session at once. Within this process:
 *  - single-flight: concurrent refreshes of one refresh token share one backend call;
 *  - a short result cache answers late requests still carrying the old cookie.
 * Shared through globalThis because proxy.ts and route handlers are separate bundles in the same Node process.
 * Several BFF instances need sticky sessions or a shared store (docs/frontend/AUTHENTICATION_SECURITY.md).
 */
interface RefreshState {
  inflight: Map<string, Promise<SessionTokens | null>>;
  recent: Map<string, { tokens: SessionTokens | null; until: number }>;
}
const g = globalThis as typeof globalThis & { __korayaRefresh?: RefreshState };
const state: RefreshState = (g.__korayaRefresh ??= { inflight: new Map(), recent: new Map() });
const RESULT_TTL_MS = 60_000;

const keyOf = (refreshToken: string) => createHash("sha256").update(refreshToken).digest("base64url");

/** Returns new tokens, or null when the session is no longer valid (the caller clears the cookie). */
export async function refreshTokens(current: SessionTokens, ctx: ForwardContext): Promise<SessionTokens | null> {
  const key = keyOf(current.refreshToken);
  const now = Date.now();
  for (const [k, v] of state.recent) if (v.until < now) state.recent.delete(k);
  const hit = state.recent.get(key);
  if (hit) return hit.tokens;
  const running = state.inflight.get(key);
  if (running) return running;

  const p = (async () => {
    try {
      const r = await backendJson<{ status: string; accessToken?: string; refreshToken?: string; expiresIn?: number; sessionId?: string }>(
        "/api/v1/auth/refresh", ctx, { refreshToken: current.refreshToken },
      );
      const tokens = r.status === 200 && r.data?.status === "AUTHENTICATED" ? tokensFrom(r.data) : null;
      // Transient failures (5xx, timeouts) must not log the user out: keep the old tokens for a retry later.
      if (r.status >= 500) throw new Error(`refresh failed with ${r.status}`);
      state.recent.set(key, { tokens, until: Date.now() + RESULT_TTL_MS });
      return tokens;
    } finally {
      state.inflight.delete(key);
    }
  })();
  state.inflight.set(key, p);
  return p;
}

/** Refresh a little before expiry so a request never reaches the backend with a token about to lapse. */
export const needsRefresh = (s: SessionTokens) => s.accessExpiresAt - Date.now() < 60_000;
