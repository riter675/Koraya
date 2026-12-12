import { describe, expect, it } from "vitest";
import { stepsFor, STEPS } from "@/features/tour/steps";
import { PermissionSet } from "@/lib/permissions";
import { parseTheme, THEMES } from "@/lib/theme";

describe("themes", () => {
  it("falls back to Koraya Signature for a missing or unknown value", () => {
    expect(parseTheme(undefined)).toBe("signature");
    expect(parseTheme("neon")).toBe("signature");
    expect(parseTheme("nuit")).toBe("nuit");
  });
  it("offers six themes with both light and dark options", () => {
    expect(THEMES).toHaveLength(6);
    expect(new Set(THEMES.map((t) => t.mode))).toEqual(new Set(["light", "dark"]));
  });
});

describe("product tour", () => {
  it("only shows screens the role can open", () => {
    const viewer = stepsFor(new PermissionSet(["ORG_READ", "REPORT_READ"]));
    expect(viewer.map((s) => s.id)).toEqual(["welcome", "overview", "reports", "help"]);
    const everything = stepsFor(new PermissionSet(STEPS.flatMap((s) => s.needs ?? [])));
    expect(everything).toHaveLength(STEPS.length);
  });
  it("adapts the wording to what the person can do", () => {
    const expenses = STEPS.find((s) => s.id === "expenses")!;
    expect(expenses.body(new PermissionSet(["EXPENSE_READ", "EXPENSE_APPROVE"]))).toContain("approuvez");
    expect(expenses.body(new PermissionSet(["EXPENSE_READ", "EXPENSE_CREATE"]))).toContain("Déclarez");
    expect(expenses.body(new PermissionSet(["EXPENSE_READ"]))).toContain("Consultez");
  });
});
