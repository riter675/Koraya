import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PERMISSIONS, PermissionSet } from "@/lib/permissions";

describe("permissions", () => {
  it("mirror the backend enum exactly", () => {
    const src = readFileSync(resolve(process.cwd(), "../src/main/kotlin/com/fincore/authorization/Permissions.kt"), "utf8");
    const block = src.slice(src.indexOf("enum class Permission"), src.indexOf("}", src.indexOf("enum class Permission")));
    // Entry names only: comments and constructor arguments (the space kinds) are not permissions.
    const code = block.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").replace(/\([^)]*\)/g, "");
    const backend = [...code.matchAll(/\b([A-Z][A-Z_]{3,})\b(?=\s*[,;])/g)].map((m) => m[1]).sort();
    expect([...PERMISSIONS].sort()).toEqual(backend);
  });
  it("answers from what the backend granted", () => {
    const p = new PermissionSet(["IMPORT_CREATE", "TRANSACTION_READ"]);
    expect(p.has("IMPORT_CREATE")).toBe(true);
    expect(p.has("RECONCILIATION_APPROVE")).toBe(false);
    expect(p.any("AUDIT_READ", "TRANSACTION_READ")).toBe(true);
    expect(p.all("AUDIT_READ", "TRANSACTION_READ")).toBe(false);
    expect(new PermissionSet(null).size).toBe(0);
  });
});
