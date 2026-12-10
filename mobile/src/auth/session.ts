import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { config } from "@/config";
import { ApiError, type ProblemBody } from "@/lib/errors/api-error";

/**
 * The person's session on this device (ADR-0023).
 *
 * - The refresh token is the only long-lived secret. It lives in the Keychain / Android Keystore, readable only while
 *   the device is unlocked and never included in backups or transferred to another device.
 * - The access token (15 min) is kept in memory only.
 * - Refreshing rotates both tokens and the backend revokes the whole session if a spent refresh token is ever reused,
 *   so refreshes are single-flight and the new refresh token is persisted before anything else uses the new access token.
 * - With biometric unlock on, a stored session is "locked" until the person passes Face ID / fingerprint; the app
 *   locks again after some time in the background.
 */

const REFRESH_KEY = "koraya.refreshToken";
const BIOMETRIC_KEY = "koraya.biometricUnlock";
const ORG_KEY = "koraya.organizationId";
const store: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export type SessionStatus = "loading" | "signedOut" | "locked" | "signedIn";

interface State {
  status: SessionStatus;
  biometricUnlock: boolean;
  organizationId: string | null;
}

interface TokenResponse {
  status?: string;
  accessToken?: string | null;
  refreshToken?: string | null;
  expiresIn?: number | null;
  mfaToken?: string | null;
}

let state: State = { status: "loading", biometricUnlock: false, organizationId: null };
let accessToken: string | null = null;
let accessExpiresAt = 0;
let refreshing: Promise<string> | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const session = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },

  /** Reads what this device remembers: nothing, a locked session, or a session to resume. */
  async restore(): Promise<void> {
    const [refresh, bio, org] = await Promise.all([
      SecureStore.getItemAsync(REFRESH_KEY, store),
      SecureStore.getItemAsync(BIOMETRIC_KEY, store),
      SecureStore.getItemAsync(ORG_KEY, store),
    ]);
    const biometricUnlock = bio === "1";
    if (!refresh) return set({ status: "signedOut", biometricUnlock: false, organizationId: null });
    set({ biometricUnlock, organizationId: org });
    if (biometricUnlock) return set({ status: "locked" });
    try {
      await refreshNow();
      set({ status: "signedIn" });
    } catch (e) {
      // Offline: keep the session and let screens retry; anything else means the session is gone.
      if (e instanceof ApiError && e.status === 0) set({ status: "signedIn" });
      else await clearLocal();
    }
  },

  /** Stores the tokens of a successful sign-in (password, or password + MFA code). */
  async signIn(tokens: TokenResponse): Promise<void> {
    await accept(tokens);
    set({ status: "signedIn" });
  },

  /** Called after a successful biometric check. */
  async unlock(): Promise<void> {
    await refreshNow();
    set({ status: "signedIn" });
  },

  lock() {
    if (state.status !== "signedIn" || !state.biometricUnlock) return;
    accessToken = null;
    accessExpiresAt = 0;
    set({ status: "locked" });
  },

  async setBiometricUnlock(on: boolean) {
    if (on) await SecureStore.setItemAsync(BIOMETRIC_KEY, "1", store);
    else await SecureStore.deleteItemAsync(BIOMETRIC_KEY, store);
    set({ biometricUnlock: on });
  },

  async setOrganization(id: string | null) {
    if (id) await SecureStore.setItemAsync(ORG_KEY, id, store);
    else await SecureStore.deleteItemAsync(ORG_KEY, store);
    set({ organizationId: id });
  },

  /** A valid access token, refreshed first when it is about to expire. */
  async accessToken(): Promise<string> {
    if (accessToken && Date.now() < accessExpiresAt - config.refreshMarginMs) return accessToken;
    return refreshNow();
  },

  /** Forces a refresh (after a 401). Concurrent callers share the same refresh. */
  refresh: () => refreshNow(),

  /** Signs out on the server (best effort) and forgets everything on the device. */
  async signOut(beforeServerLogout?: (token: string) => Promise<void>): Promise<void> {
    // A locked session has no access token in memory: renew it once so the server session is really closed.
    const token = accessToken ?? (await refreshNow().catch(() => null));
    if (token) {
      try {
        await beforeServerLogout?.(token);
        await fetch(`${config.apiUrl}/api/v1/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      } catch {
        // Offline: the server session expires on its own; the device forgets it now.
      }
    }
    await clearLocal();
  },

  /** The server said the session is over (refresh refused): forget it locally. */
  async expire(): Promise<void> {
    await clearLocal();
  },
};

async function clearLocal() {
  accessToken = null;
  accessExpiresAt = 0;
  await Promise.all([
    SecureStore.deleteItemAsync(REFRESH_KEY, store),
    SecureStore.deleteItemAsync(BIOMETRIC_KEY, store),
    SecureStore.deleteItemAsync(ORG_KEY, store),
  ]);
  set({ status: "signedOut", biometricUnlock: false, organizationId: null });
}

async function accept(tokens: TokenResponse): Promise<string> {
  if (!tokens.accessToken || !tokens.refreshToken) throw new ApiError(500, { detail: "Incomplete token response" });
  // Persist the rotated refresh token first: if the app dies right after, the next start uses the live one.
  await SecureStore.setItemAsync(REFRESH_KEY, tokens.refreshToken, store);
  accessToken = tokens.accessToken;
  accessExpiresAt = Date.now() + (tokens.expiresIn ?? 900) * 1000;
  return accessToken;
}

function refreshNow(): Promise<string> {
  refreshing ??= (async () => {
    try {
      const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY, store);
      if (!refreshToken) throw new ApiError(401, { code: "SESSION_EXPIRED" });
      let res: Response;
      try {
        res = await fetch(`${config.apiUrl}/api/v1/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ refreshToken }),
        });
      } catch {
        throw new ApiError(0, { detail: "Network error" });
      }
      const body = (await res.json().catch(() => null)) as (TokenResponse & ProblemBody) | null;
      if (!res.ok) {
        const err = new ApiError(res.status, body, res.headers);
        // Refused (expired, revoked, reused): the session is over on this device too.
        if (res.status === 401 || res.status === 403) await clearLocal();
        throw err;
      }
      return await accept(body ?? {});
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export function useSession(): State {
  return useSyncExternalStore(session.subscribe, session.get, session.get);
}
