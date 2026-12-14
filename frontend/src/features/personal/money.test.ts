import { describe, expect, it } from "vitest";
import { direction, entryToMinor, formatPersonalMoney, pressKey, type KeypadKey } from "./money";

const type = (keys: KeypadKey[], currency = "XOF") => keys.reduce((e, k) => pressKey(e, k, currency), "");

describe("formatPersonalMoney", () => {
  it("writes FCFA with fr-FR narrow no-break spaces and a true minus", () => {
    expect(formatPersonalMoney(1_650_000, "XOF")).toBe("1 650 000 FCFA");
    expect(formatPersonalMoney(-2_500, "XOF")).toBe("−2 500 FCFA");
    expect(formatPersonalMoney(4_000, "XOF", { signed: true })).toBe("+4 000 FCFA");
    expect(formatPersonalMoney(123_456, "EUR")).toBe("1 234,56 €");
  });
  it("only reads the direction of a backend amount", () => {
    expect([direction(5), direction(-5), direction(0)]).toEqual(["in", "out", "zero"]);
  });
});

describe("keypad entry", () => {
  it("builds whole francs, with 000 and backspace", () => {
    expect(type(["2", "5", "000"])).toBe("25000");
    expect(entryToMinor(type(["2", "5", "000"]), "XOF")).toBe(25_000n);
    expect(type(["2", "5", "000", "back"])).toBe("2500");
    expect(type(["0", "0", "7"])).toBe("7");
    expect(type([","])).toBe("");
  });
  it("accepts the decimals the currency has, never more", () => {
    expect(type([",", "5"], "EUR")).toBe("0,5");
    expect(entryToMinor("0,5", "EUR")).toBe(50n);
    expect(type(["1", ",", "2", "5", "9"], "EUR")).toBe("1,25");
    expect(entryToMinor("12,", "EUR")).toBe(1_200n);
  });
  it("refuses what the backend would refuse (10^15 minor units)", () => {
    const max = Array<KeypadKey>(15).fill("9");
    expect(type(max)).toBe("9".repeat(15));
    expect(type([...max, "9"])).toBe("9".repeat(15));
    expect(() => entryToMinor("1.5", "EUR")).toThrow();
  });
});
