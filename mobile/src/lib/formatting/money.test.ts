/// <reference types="jest" />
import { decimalBodySerializer, decimalToken, formatMoney, parseMoney } from "./money";

describe("money (copy of the web helpers)", () => {
  it("parses French input exactly, per currency precision", () => {
    expect(parseMoney("25 000", "XOF")).toBe(25000n);
    expect(parseMoney("1 500,50", "EUR")).toBe(150050n);
    expect(() => parseMoney("10,5", "XOF")).toThrow();
  });

  it("sends the exact decimal, never a binary float", () => {
    const body = decimalBodySerializer({ amount: decimalToken(90071992547409931n, "EUR"), currency: "EUR" });
    expect(body).toBe('{"amount":900719925474099.31,"currency":"EUR"}');
  });

  it("formats with the currency", () => {
    expect(formatMoney(150050, "EUR").replace(/\s/g, " ")).toBe("1 500,50 €");
  });
});
