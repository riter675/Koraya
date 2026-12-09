import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/errors/api-error";
import { errorMessage } from "@/lib/errors/messages";

describe("ApiError", () => {
  it("keeps the backend code, traceId and field errors", () => {
    const e = new ApiError(422, { code: "VALIDATION_ERROR", traceId: "t-1", errors: { email: "invalid" }, detail: "bad" });
    expect(e.code).toBe("VALIDATION_ERROR");
    expect(e.traceId).toBe("t-1");
    expect(e.fieldErrors).toEqual({ email: "invalid" });
  });
  it("falls back to the X-Request-Id header and a status code", () => {
    const e = new ApiError(503, null, new Headers({ "x-request-id": "req-9", "retry-after": "30" }));
    expect(e.code).toBe("INTERNAL_ERROR");
    expect(e.traceId).toBe("req-9");
    expect(e.retryAfterSeconds).toBe(30);
  });
});

describe("messages", () => {
  it("branches on code, not on the English detail", () => {
    expect(errorMessage(new ApiError(409, { code: "CONCURRENT_MODIFICATION", detail: "Version is stale" }))).toMatch(/modifié/);
  });
  it("uses Retry-After for rate limits", () => {
    expect(errorMessage(new ApiError(429, { code: "RATE_LIMITED" }, new Headers({ "retry-after": "12" })))).toContain("12 s");
  });
  it("has a safe fallback", () => {
    expect(errorMessage(new Error("x"))).toMatch(/inattendue/);
    expect(errorMessage(new ApiError(500, { code: "SOMETHING_NEW" }))).toMatch(/inattendue/);
  });
});
