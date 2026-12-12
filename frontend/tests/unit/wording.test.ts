import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { auditActionLabel, objectTypeLabel } from "@/lib/formatting/audit";
import { describeDevice } from "@/lib/formatting/device";
import { plural } from "@/lib/formatting/plural";

function kotlinSources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? kotlinSources(p) : p.endsWith(".kt") ? [p] : [];
  });
}
const backend = kotlinSources("../src/main/kotlin").map((f) => readFileSync(f, "utf8")).join("\n");

describe("audit wording", () => {
  it("has a French label for every action the backend records", () => {
    const actions = new Set([...backend.matchAll(/AuditEntry\(\s*"([a-z_]+\.[a-z_.]+)"/g)].map((m) => m[1]!));
    expect(actions.size).toBeGreaterThan(50);
    expect([...actions].filter((a) => auditActionLabel(a) === a)).toEqual([]);
  });
  it("has a French label for every object type", () => {
    const types = new Set([...backend.matchAll(/objectType = "([a-z_]+)"/g)].map((m) => m[1]!));
    expect([...types].filter((t) => objectTypeLabel(t) === t)).toEqual([]);
  });
});

describe("plain wording", () => {
  it("agrees plurals the French way", () => {
    expect(plural(0, "dépense", "dépenses")).toBe("0 dépense");
    expect(plural(1, "dépense", "dépenses")).toBe("1 dépense");
    expect(plural(1200, "dépense", "dépenses")).toBe("1 200 dépenses");
  });
  it("describes devices in words", () => {
    expect(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36")).toBe("Chrome sur Windows");
    expect(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1")).toBe("Safari sur iPhone ou iPad");
    expect(describeDevice("node")).toBe("Script ou outil connecté");
    expect(describeDevice(null)).toBe("Appareil inconnu");
  });
});
