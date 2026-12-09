import { ApiError, type ProblemBody } from "@/lib/errors/api-error";

/** Calls to the BFF's dedicated auth handlers (they never return tokens). */
export async function postAuth<T>(path: "/bff/auth/login" | "/bff/auth/mfa", body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "x-koraya-csrf": "1" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, null);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data as ProblemBody | null, res.headers);
  return data as T;
}

/** Only same-site application paths are accepted as a post-login destination (no open redirect). */
export function safeNext(next: string | null | undefined, fallback = "/app"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next.startsWith("/app") || next.startsWith("/invitations/") ? next : fallback;
}

/** Reads a one-time token from the address bar and removes it (history, screenshots, Referer). */
export function takeTokenFromUrl(): string | null {
  const url = new URL(window.location.href);
  const token = url.searchParams.get("token");
  if (token) {
    url.searchParams.delete("token");
    window.history.replaceState(null, "", url.pathname + (url.search ? url.search : ""));
  }
  return token;
}

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;
