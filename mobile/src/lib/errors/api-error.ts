// Copied from frontend/src/lib/errors/api-error.ts — keep both copies identical below this line (see mobile/README.md).
/**
 * Every failed call becomes an ApiError carrying the backend's stable `code` and `traceId` (RFC 9457 body).
 * Screens branch on `code`, never on the English `detail` text.
 */
export interface ProblemBody {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  traceId?: string;
  errors?: Record<string, string>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly traceId?: string;
  readonly fieldErrors: Record<string, string>;
  readonly retryAfterSeconds?: number;

  constructor(status: number, body: ProblemBody | null, headers?: Headers) {
    super(body?.detail ?? body?.title ?? `HTTP ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.code = body?.code ?? fallbackCode(status);
    this.traceId = body?.traceId ?? headers?.get("x-request-id") ?? undefined;
    this.fieldErrors = body?.errors ?? {};
    const ra = headers?.get("retry-after");
    this.retryAfterSeconds = ra && /^\d+$/.test(ra) ? Number(ra) : undefined;
  }
}

function fallbackCode(status: number): string {
  if (status === 0) return "NETWORK_ERROR";
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 422) return "VALIDATION_ERROR";
    if (status === 413) return "PAYLOAD_TOO_LARGE";
  if (status === 429) return "RATE_LIMITED";
  if (status >= 500) return "INTERNAL_ERROR";
  return "REQUEST_FAILED";
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;
