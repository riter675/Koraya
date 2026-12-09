import { describe, expect, it } from "vitest";
import { formatAmount, formatMoney, minorDigits, MoneyParseError, parseMoney, ratio, sumMinor, toApiMinor, toDecimalString } from "@/lib/formatting/money";

const nbsp = (s: string) => s.replace(/[  ]/g, " ");

describe("minor digits", () => {
  it("follows ISO 4217 like the backend", () => {
    expect(minorDigits("XOF")).toBe(0);
    expect(minorDigits("xaf")).toBe(0);
    expect(minorDigits("EUR")).toBe(2);
    expect(minorDigits("KWD")).toBe(3);
  });
  it("rejects malformed codes", () => {
    expect(() => minorDigits("EURO")).toThrow(RangeError);
  });
});

describe("exact decimal conversion", () => {
  it.each([
    [12345, 2, "123.45"], [-5, 2, "-0.05"], [25000, 0, "25000"], [0, 2, "0.00"], [1, 3, "0.001"],
    [Number.MAX_SAFE_INTEGER, 2, "90071992547409.91"],
  ])("%s with %s digits → %s", (v, d, out) => expect(toDecimalString(v, d)).toBe(out));
  it("refuses non-integer or unsafe numbers instead of rounding", () => {
    expect(() => toDecimalString(1.5, 2)).toThrow(RangeError);
    expect(() => toDecimalString(2 ** 60, 0)).toThrow(RangeError);
  });
  it("handles bigint beyond 2^53 exactly", () => {
    expect(toDecimalString(123456789012345678901n, 2)).toBe("1234567890123456789.01");
  });
});

describe("formatting", () => {
  it("prints XOF without decimals", () => {
    expect(nbsp(formatMoney(2500000, "XOF"))).toBe("2 500 000 F CFA");
  });
  it("prints EUR with two decimals and the sign", () => {
    expect(nbsp(formatMoney(-150050, "EUR"))).toBe("-1 500,50 €");
    expect(nbsp(formatMoney(150050, "EUR", { signed: true }))).toBe("+1 500,50 €");
  });
  it("can show the ISO code", () => {
    expect(nbsp(formatMoney(1000, "XOF", { display: "code" }))).toBe("1 000 XOF");
  });
  it("formats amounts beyond float precision exactly", () => {
    expect(nbsp(formatAmount(9007199254740991, "EUR"))).toBe("90 071 992 547 409,91");
  });
});

describe("parsing user input", () => {
  it.each([
    ["25 000", "XOF", 25000n], ["1 234,56", "EUR", 123456n], ["1234.5", "EUR", 123450n], ["1.234.567", "XOF", 1234567n],
    ["1.234,56", "EUR", 123456n], ["-12", "EUR", -1200n], ["0,1", "EUR", 10n], ["1 000", "XOF", 1000n],
    ["0.3", "EUR", 30n],
  ])("%s %s → %s", (input, cur, out) => expect(parseMoney(input, cur)).toBe(out));
  it("never rounds extra decimals", () => {
    expect(() => parseMoney("10,5", "XOF")).toThrow(MoneyParseError);
    expect(() => parseMoney("1,234", "EUR")).toThrow(/au plus 2/);
  });
  it("rejects garbage and empty input", () => {
    expect(() => parseMoney("", "EUR")).toThrow(MoneyParseError);
    expect(() => parseMoney("12a", "EUR")).toThrow(MoneyParseError);
    expect(() => parseMoney("1e5", "EUR")).toThrow(MoneyParseError);
  });
  it("refuses amounts JSON cannot carry exactly", () => {
    expect(() => parseMoney("90071992547409920", "XOF")).toThrow(/trop élevé/);
  });
});

describe("arithmetic guards", () => {
  it("sums one currency exactly", () => {
    expect(sumMinor([{ amountMinor: 10, currency: "EUR" }, { amountMinor: 20, currency: "eur" }], "EUR")).toBe(30n);
  });
  it("refuses to mix currencies", () => {
    expect(() => sumMinor([{ amountMinor: 10, currency: "EUR" }, { amountMinor: 20, currency: "XOF" }], "EUR")).toThrow(/explicit conversion/);
  });
  it("converts to API numbers only when exact", () => {
    expect(toApiMinor(25000n)).toBe(25000);
    expect(() => toApiMinor(2n ** 60n)).toThrow(RangeError);
  });
  it("computes display ratios from integers", () => {
    expect(ratio(1, 3)).toBe(0.3333);
    expect(ratio(5, 0)).toBe(0);
  });
});

describe("exact decimal JSON bodies", () => {
  it("writes the decimal as a JSON number token without float conversion", async () => {
    const { decimalToken, decimalBodySerializer } = await import("@/lib/formatting/money");
    const body = { description: "Loyer", amount: decimalToken(9007199254740991n, "EUR"), currency: "EUR" };
    const json = decimalBodySerializer(body);
    expect(json).toBe('{"description":"Loyer","amount":90071992547409.91,"currency":"EUR"}');
    expect(decimalBodySerializer({ amount: decimalToken(25000n, "XOF") })).toBe('{"amount":25000}');
  });
  it("does not touch user text that looks similar", async () => {
    const { decimalBodySerializer } = await import("@/lib/formatting/money");
    expect(decimalBodySerializer({ note: "dec:12.5" })).toBe('{"note":"dec:12.5"}');
  });
});
