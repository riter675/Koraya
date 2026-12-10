import createClient, { type Middleware } from "openapi-fetch";
import { session } from "@/auth/session";
import { config } from "@/config";
import { ApiError, type ProblemBody } from "@/lib/errors/api-error";
import type { components, paths } from "./schema";

export type Schemas = components["schemas"];

/** Calls that carry no access token (they create or renew one). */
const PUBLIC_PATHS = ["/api/v1/auth/login", "/api/v1/auth/refresh", "/api/v1/auth/mfa/verify", "/api/v1/auth/password/reset"];
const isPublic = (url: string) => PUBLIC_PATHS.some((p) => new URL(url).pathname.startsWith(p));

/** A pristine copy of each authorized request, so a 401 can be retried once with a fresh token. */
const retryCopies = new WeakMap<Request, Request>();

const bearer: Middleware = {
  async onRequest({ request }) {
    if (isPublic(request.url)) return request;
    const token = await session.accessToken();
    const authorized = new Request(request, { headers: withAuth(request.headers, token) });
    retryCopies.set(authorized, authorized.clone());
    return authorized;
  },
  async onResponse({ request, response }) {
    const copy = retryCopies.get(request);
    if (response.status !== 401 || !copy) return undefined; // unchanged
    // The access token was refused (revoked, clock skew): refresh once and replay the original request.
    const token = await session.refresh();
    return fetch(new Request(copy, { headers: withAuth(copy.headers, token) }));
  },
};

function withAuth(headers: Headers, token: string): Headers {
  const h = new Headers(headers);
  h.set("Authorization", `Bearer ${token}`);
  return h;
}

// fetch is looked up at call time (not captured at import), so the 401 replay and tests use the same function.
export const api = createClient<paths>({ baseUrl: config.apiUrl, headers: { Accept: "application/json" }, fetch: (r) => globalThis.fetch(r) });
api.use(bearer);

/** Returns data or throws an ApiError carrying the backend's stable code (screens branch on the code). */
export async function unwrap<T>(call: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  let result: { data?: T; error?: unknown; response: Response };
  try {
    result = await call;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, { detail: "Network error" });
  }
  const { data, error, response } = result;
  if (response.ok) return data as T;
  const body = (error && typeof error === "object" ? error : null) as ProblemBody | null;
  throw new ApiError(response.status, body, response.headers);
}

/** Authorized raw request for what openapi-fetch does not model (multipart upload), with the same 401 retry. */
export async function authorizedFetch(path: string, init: () => RequestInit): Promise<Response> {
  const send = async (token: string) => {
    const i = init();
    const headers = new Headers(i.headers);
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("Accept", "application/json");
    try {
      return await fetch(`${config.apiUrl}${path}`, { ...i, headers });
    } catch {
      throw new ApiError(0, { detail: "Network error" });
    }
  };
  let res = await send(await session.accessToken());
  if (res.status === 401) res = await send(await session.refresh());
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ProblemBody | null;
    throw new ApiError(res.status, body, res.headers);
  }
  return res;
}

/** A fresh key per user intent; reuse it when retrying the same submission. */
export function newIdempotencyKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
