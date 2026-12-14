import { describe, expect, it } from "vitest";
import { calendarWeeks, heatLevel, largest, monthPeriod, parseMonth, periodLabel, share, shiftMonth, sixMonths } from "./analysis";

const TODAY = "2026-12-14";

describe("analysis periods — calendar arithmetic only", () => {
  it("reads the month from the URL, refusing malformed and future months", () => {
    expect(parseMonth("2026-11", TODAY)).toBe("2026-11");
    expect(parseMonth(undefined, TODAY)).toBe("2026-12");
    expect(parseMonth("2027-01", TODAY)).toBe("2026-12");
    expect(parseMonth("2026-13", TODAY)).toBe("2026-12");
    expect(parseMonth(["2026-10", "2026-09"], TODAY)).toBe("2026-10");
  });

  it("stops the current month at today and marks it partial", () => {
    expect(monthPeriod("2026-12", TODAY)).toEqual({ month: "2026-12", from: "2026-12-01", to: "2026-12-14", partial: true });
    expect(monthPeriod("2026-02", TODAY)).toEqual({ month: "2026-02", from: "2026-02-01", to: "2026-02-28", partial: false });
    expect(periodLabel(monthPeriod("2026-12", TODAY))).toBe("DÉCEMBRE 2026, DU 1 AU 14");
    expect(periodLabel(monthPeriod("2026-11", TODAY))).toBe("NOVEMBRE 2026");
  });

  it("covers six months across a year boundary in one period", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(sixMonths("2026-02", TODAY)).toEqual({ from: "2025-09-01", to: "2026-02-28", months: ["2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02"] });
  });

  it("lays December 2026 out in Monday-first weeks (the 1st is a Tuesday)", () => {
    const weeks = calendarWeeks("2026-12");
    expect(weeks[0]).toEqual([null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(weeks.at(-1)).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", null, null, null]);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
  });
});

describe("analysis geometry — ratios for drawing, exact beyond 2^53", () => {
  it("finds the largest amount by comparison, numbers and decimal strings alike", () => {
    expect(largest([-20000, 6000, "35000"])).toBe(35000n);
    expect(largest([])).toBe(0n);
    expect(largest(["18014398509481983", "18014398509481982"])).toBe(18014398509481983n);
  });

  it("gives a share between 0 and 1, without losing digits beyond 2^53", () => {
    expect(share(5000, 20000n)).toBe(0.25);
    expect(share(-20000, 20000n)).toBe(1);
    expect(share(1, 0n)).toBe(0);
    // Number() of these two would be equal; the BigInt ratio still tells them apart from a half.
    expect(share("9007199254740993", 18014398509481986n)).toBe(0.5);
    expect(share("9007199254740991", 18014398509481986n)).toBeLessThan(0.5);
  });

  it("shades a day 0 when nothing was spent, then 1 to 4", () => {
    expect(heatLevel(0, 20000n)).toBe(0);
    expect(heatLevel(1, 20000n)).toBe(1);
    expect(heatLevel(10000, 20000n)).toBe(2);
    expect(heatLevel(15000, 20000n)).toBe(3);
    expect(heatLevel(15100, 20000n)).toBe(4);
    expect(heatLevel(20000, 20000n)).toBe(4);
  });
});
