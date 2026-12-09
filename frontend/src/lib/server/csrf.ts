import "server-only";
import { serverEnv } from "./env";

export const CSRF_HEADER = "x-koraya-csrf";

/**
 * Cookie-authenticated mutations must come from our own pages:
 *  1. Origin (or, failing that, Sec-Fetch-Site) must be same-origin;
 *  2. a custom header must be present, which a cross-site form or simple request cannot set.
 * SameSite=Lax on the session cookie is a third layer, not the only one.
 */
export function isSameOriginMutation(req: Request): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return true;
  if (req.headers.get(CSRF_HEADER) !== "1") return false;
  const origin = req.headers.get("origin");
  if (origin) return origin === serverEnv().publicOrigin || origin === new URL(req.url).origin;
  return req.headers.get("sec-fetch-site") === "same-origin";
}
