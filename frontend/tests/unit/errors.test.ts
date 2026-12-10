import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/errors/api-error";
import { errorMessage, hasKnownMessage } from "@/lib/errors/messages";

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

describe("French coverage of backend error codes", () => {
  it("never shows the English detail of an unknown validation code", () => {
    expect(errorMessage(new ApiError(422, { code: "SOMETHING_NEW", detail: "Some English detail" }))).not.toContain("English");
  });

  it("has a French message for every error code the Kotlin backend can return", () => {
    const root = join(__dirname, "../../../src/main/kotlin");
    const files: string[] = [];
    const walk = (dir: string) => readdirSync(dir).forEach((f) => {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p); else if (p.endsWith(".kt")) files.push(p);
    });
    walk(root);
    const codes = new Set<string>();
    // Codes of API problems only: import row diagnostics (RowError) are a report, labelled by the import screen.
    const patterns = [/code = "([A-Z][A-Z0-9_]{3,})"/g, /Exception\("[^"]*", "([A-Z][A-Z0-9_]{3,})"/g, /FileRejectedException\("([A-Z][A-Z0-9_]{3,})"/g];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      for (const re of patterns) for (const m of text.matchAll(re)) codes.add(m[1]!);
    }
    expect(codes.size).toBeGreaterThan(50);
    expect([...codes].filter((c) => !hasKnownMessage(c)).sort()).toEqual([]);
  });
});
