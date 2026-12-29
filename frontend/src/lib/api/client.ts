import createClient, { type Middleware } from "openapi-fetch";
import { ApiError, type ProblemBody } from "@/lib/errors/api-error";
import type { components, paths } from "./schema";

export type Schemas = components["schemas"];

/** The browser only ever talks to the same-origin BFF; it never sees a backend token. */
export const BFF_BASE = "/bff";

export const csrf: Middleware = {
  onRequest({ request }) {
    if (!["GET", "HEAD"].includes(request.method)) request.headers.set("x-koraya-csrf", "1");
    return request;
  },
};

/** Lets the app react globally when the session is gone (redirect to sign-in). */
type Listener = (error: ApiError) => void;
const unauthorizedListeners = new Set<Listener>();
export function onUnauthorized(fn: Listener): () => void {
  unauthorizedListeners.add(fn);
  return () => unauthorizedListeners.delete(fn);
}

export const api = createClient<paths>({ baseUrl: BFF_BASE, credentials: "same-origin" });
api.use(csrf);

/**
 * Unwraps an openapi-fetch result: returns data or throws an ApiError with the backend's code and traceId.
 * Usage: `const org = await unwrap(api.GET("/api/v1/organizations/{id}", { params: { path: { id } } }))`.
 */
export async function unwrap<T>(call: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  let result: { data?: T; error?: unknown; response: Response };
  try {
    result = await call;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, { detail: "Network error" });
  }
  const { data, error, response } = result;
  if (response.ok) return data as T;
  const body = (error && typeof error === "object" ? error : null) as ProblemBody | null;
  const err = new ApiError(response.status, body, response.headers);
  if (response.status === 401) unauthorizedListeners.forEach((l) => l(err));
  throw err;
}

/** Version for If-Match, from the entity's `version` field (the backend's ETag is the same number). */
export const ifMatch = (version: number | undefined | null) => (version == null ? {} : { "If-Match": String(version) });

/** A fresh key per user intent: reuse the SAME key when retrying the same submission. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

/**
 * Raw fetch through the BFF for what openapi-fetch does not model well (multipart uploads, file downloads).
 */
export async function bffFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.method && !["GET", "HEAD"].includes(init.method)) headers.set("x-koraya-csrf", "1");
  let res: Response;
  try {
    res = await fetch(`${BFF_BASE}${path}`, { ...init, headers, credentials: "same-origin" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, { detail: "Network error" });
  }
  if (!res.ok) {
    let body: ProblemBody | null = null;
    try { body = (await res.json()) as ProblemBody; } catch { body = null; }
    const err = new ApiError(res.status, body, res.headers);
    if (res.status === 401) unauthorizedListeners.forEach((l) => l(err));
    throw err;
  }
  return res;
}

/** Downloads a server-generated file (CSV / JSON export) without holding a token in the page. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const res = await bffFetch(path);
  const blob = await res.blob();
  const disposition = res.headers.get("content-disposition") ?? "";
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  const name = match?.[1] ? decodeURIComponent(match[1]) : fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/[\/:*?"<>|]/g, "_");
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
