/// <reference types="jest" />
import { frenchDay, localIsoDay, parseFrenchDate } from "./input";

describe("parseFrenchDate", () => {
  it.each([
    ["05/03/2026", "2026-03-05"],
    ["5/3/2026", "2026-03-05"],
    ["29-02-2024", "2024-02-29"],
    [" 31.12.2025 ", "2025-12-31"],
  ])("reads %s", (input, iso) => expect(parseFrenchDate(input)).toBe(iso));

  it.each(["31/02/2026", "29/02/2025", "00/01/2026", "12/13/2026", "2026-03-05", "05/03/26", "", "abc"])(
    "rejects %s", (input) => expect(parseFrenchDate(input)).toBeNull());
});

describe("local days", () => {
  it("formats the local calendar day, never shifted to UTC", () => {
    const lateEvening = new Date(2026, 0, 31, 23, 30);
    expect(frenchDay(lateEvening)).toBe("31/01/2026");
    expect(localIsoDay(lateEvening)).toBe("2026-01-31");
    expect(parseFrenchDate(frenchDay(lateEvening))).toBe(localIsoDay(lateEvening));
  });
});
