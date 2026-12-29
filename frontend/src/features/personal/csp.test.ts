import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The CSP (style-src 'self' 'nonce-…', no 'unsafe-inline') silently drops every server-rendered style="" attribute.
// Personnel styles therefore live in personal.css; this guard keeps inline styles from creeping back in.
const ROOTS = ["src/components/personal", "src/features/personal", "src/app/app/personnel"];
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(f) && !/\.test\.tsx$/.test(f) ? [p] : [];
  });

describe("Personnel and the CSP", () => {
  it("renders no inline style attribute", () => {
    const offenders = ROOTS.flatMap(files).filter((f) => /\sstyle=\{/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
