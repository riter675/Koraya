import { describe, expect, it } from "vitest";
import { MAX_ENTRY_MINOR, direction, entryToMinor, formatPersonalMoney, pressKey, toApiMinor, withinEntryLimit, type KeypadKey } from "./money";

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

describe("amount limits (10^15 minor units, inclusive, as the backend's MAX_AMOUNT)", () => {
  const ONE_E15 = 1_000_000_000_000_000;

  it("keeps the limit below Number.MAX_SAFE_INTEGER, so every amount sent is exact", () => {
    expect(MAX_ENTRY_MINOR).toBe(10n ** 15n);
    expect(MAX_ENTRY_MINOR < BigInt(Number.MAX_SAFE_INTEGER)).toBe(true);
  });

  it("lets the keypad reach exactly 10^15 FCFA and refuses one more digit", () => {
    const atLimit = type(["1", "000", "000", "000", "000", "000"]);
    expect(atLimit).toBe("1000000000000000");
    expect(entryToMinor(atLimit, "XOF")).toBe(10n ** 15n);
    expect(pressKey(atLimit, "0", "XOF")).toBe(atLimit);
    expect(pressKey(atLimit, "000", "XOF")).toBe(atLimit);
    expect(pressKey("999999999999999", "9", "XOF")).toBe("999999999999999");
  });

  it("applies the same limit in minor units for a currency with cents", () => {
    // 10^15 cents = 10 000 000 000 000,00 €
    const atLimit = type(["1", "000", "000", "000", "000", "0"], "EUR");
    expect(entryToMinor(atLimit, "EUR")).toBe(10n ** 15n);
    expect(pressKey(atLimit, "0", "EUR")).toBe(atLimit);
    expect(pressKey(`${atLimit},`, "0", "EUR")).toBe(`${atLimit},0`);
    expect(pressKey(`${atLimit},0`, "1", "EUR")).toBe(`${atLimit},0`);
    expect(pressKey("9999999999999,9", "9", "EUR")).toBe("9999999999999,99");
  });

  it("withinEntryLimit is inclusive on both signs", () => {
    expect(withinEntryLimit(10n ** 15n)).toBe(true);
    expect(withinEntryLimit(-(10n ** 15n))).toBe(true);
    expect(withinEntryLimit(10n ** 15n + 1n)).toBe(false);
    expect(withinEntryLimit(-(10n ** 15n) - 1n)).toBe(false);
  });

  it("toApiMinor converts exactly up to the limit, and refuses rather than rounds beyond it", () => {
    expect(toApiMinor(10n ** 15n)).toBe(ONE_E15);
    expect(toApiMinor(-(10n ** 15n))).toBe(-ONE_E15);
    expect(toApiMinor(0n)).toBe(0);
    expect(toApiMinor(999_999_999_999_999n)).toBe(999_999_999_999_999);
    expect(() => toApiMinor(10n ** 15n + 1n)).toThrow(RangeError);
    expect(() => toApiMinor(-(10n ** 15n) - 1n)).toThrow(RangeError);
    // Beyond 2^53 a plain Number() would silently round: 2^53 + 1 becomes 2^53.
    expect(Number(2n ** 53n + 1n)).toBe(2 ** 53);
    expect(() => toApiMinor(2n ** 53n + 1n)).toThrow(RangeError);
    expect(() => toApiMinor(10n ** 18n)).toThrow(RangeError);
    expect(() => toApiMinor(1500 as unknown as bigint)).toThrow(TypeError);
  });
});

describe("amounts beyond 2^53 − 1 read from the backend (sums of imported lines)", () => {
  // fr-FR spaces are U+202F / U+00A0: compared as plain spaces, the digits are what matters here.
  const plain = (s: string) => s.replace(/[\u202f\u00a0]/g, " ");

  it("formats the decimal string digit for digit, in FCFA and in euros", () => {
    expect(plain(formatPersonalMoney("18014398509481983", "XOF"))).toBe("18 014 398 509 481 983 FCFA");
    expect(plain(formatPersonalMoney("-9007199254740993", "EUR"))).toBe("−90 071 992 547 409,93 €");
    expect(plain(formatPersonalMoney("9223372036854775807", "XOF", { signed: true }))).toBe("+9 223 372 036 854 775 807 FCFA");
  });

  it("reads the direction from the exact value", () => {
    expect(direction("18014398509481983")).toBe("in");
    expect(direction("-18014398509481983")).toBe("out");
  });

  it("refuses a number that has already lost digits, and anything that is not an integer", () => {
    expect(() => formatPersonalMoney(18014398509481984, "XOF")).toThrow(RangeError);
    for (const bad of ["1.5", "", "12a", "1e20", " 12"]) expect(() => formatPersonalMoney(bad, "XOF")).toThrow(RangeError);
  });
});
