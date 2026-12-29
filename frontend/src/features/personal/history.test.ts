import { describe, expect, it } from "vitest";
import { EMPTY_FILTER, MAX_QUERY, historyQuery, historySearch, isFiltered, minorToEntry, normalizeEntry, parseHistoryFilter } from "./history";
import { entryToMinor } from "./money";

const ACCOUNT = "3f0c2a5e-9b1d-4c7e-8a6f-1d2e3f4a5b6c";

describe("history filter — URL ⇄ backend parameters", () => {
  it("reads a complete filter from the URL and writes it back unchanged", () => {
    const f = parseHistoryFilter({ q: "marché", compte: ACCOUNT, sens: "sorties", etat: "exclues" });
    expect(f).toEqual({ ...EMPTY_FILTER, q: "marché", accountId: ACCOUNT, kind: "out", state: "excluded" });
    expect(parseHistoryFilter(new URLSearchParams(historySearch(f).slice(1)))).toEqual(f);
  });

  it("ignores malformed values instead of sending them", () => {
    const f = parseHistoryFilter({ compte: "../../etc", sens: "DEBIT", etat: "x", q: ["a", "b"] });
    expect(f).toEqual({ ...EMPTY_FILTER, q: "a" });
    expect(parseHistoryFilter({ q: "x".repeat(500) }).q).toHaveLength(MAX_QUERY);
  });

  it("is empty with no filter, so the URL stays /historique", () => {
    expect(historySearch(EMPTY_FILTER)).toBe("");
    expect(historySearch({ ...EMPTY_FILTER, q: "   " })).toBe("");
    expect(isFiltered(EMPTY_FILTER)).toBe(false);
    expect(historyQuery(EMPTY_FILTER)).toEqual({});
  });

  it("maps each state onto the backend's own flags (a cancelled operation is also excluded, D1)", () => {
    expect(historyQuery({ ...EMPTY_FILTER, state: "counted" })).toEqual({ excluded: false });
    expect(historyQuery({ ...EMPTY_FILTER, state: "excluded" })).toEqual({ excluded: true, cancelled: false });
    expect(historyQuery({ ...EMPTY_FILTER, state: "cancelled" })).toEqual({ cancelled: true });
  });

  it("maps the direction and trims the search", () => {
    expect(historyQuery({ ...EMPTY_FILTER, kind: "out", q: "  taxi " })).toEqual({ direction: "DEBIT", q: "taxi" });
    expect(historyQuery({ ...EMPTY_FILTER, kind: "in", accountId: ACCOUNT })).toEqual({ direction: "CREDIT", accountId: ACCOUNT });
  });
});

describe("history filter — category and period, set from the analysis (P3.5)", () => {
  const CAT = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";

  it("reads a category or « sans », and a period, then writes them back", () => {
    const f = parseHistoryFilter({ categorie: CAT, du: "2026-12-01", au: "2026-12-14", sens: "sorties" });
    expect(f).toEqual({ ...EMPTY_FILTER, category: CAT, from: "2026-12-01", to: "2026-12-14", kind: "out" });
    expect(parseHistoryFilter(new URLSearchParams(historySearch(f).slice(1)))).toEqual(f);
    expect(parseHistoryFilter({ categorie: "sans" }).category).toBe("none");
  });

  it("maps them onto categoryId / uncategorized and from / to", () => {
    expect(historyQuery({ ...EMPTY_FILTER, category: CAT, from: "2026-12-02", to: "2026-12-02" })).toEqual({ categoryId: CAT, from: "2026-12-02", to: "2026-12-02" });
    expect(historyQuery({ ...EMPTY_FILTER, category: "none" })).toEqual({ uncategorized: true });
  });

  it("ignores a malformed category, an impossible date and a reversed period", () => {
    expect(parseHistoryFilter({ categorie: "Alimentation", du: "2026-13-01" })).toEqual(EMPTY_FILTER);
    expect(parseHistoryFilter({ du: "2026-12-14", au: "2026-12-01" })).toEqual(EMPTY_FILTER);
  });
});

describe("amount fields of the edit forms — exact, from the backend's value", () => {
  it("writes the absolute value in the currency's units", () => {
    expect(minorToEntry(-25000, "XOF")).toBe("25000");
    expect(minorToEntry(1250, "EUR")).toBe("12,50");
    expect(minorToEntry(-5, "EUR")).toBe("0,05");
  });

  it("stays exact for an imported line beyond 2^53 − 1 read as a decimal string", () => {
    expect(minorToEntry("9007199254740993", "XOF")).toBe("9007199254740993");
    expect(entryToMinor(minorToEntry("-9007199254740993", "XOF"), "XOF")).toBe(9007199254740993n);
  });

  it("round-trips through entryToMinor, the only conversion the web sends from", () => {
    for (const [v, c] of [[-1, "XOF"], [999_999, "XOF"], [10, "EUR"], [123_456_789, "EUR"]] as const) {
      expect(entryToMinor(minorToEntry(v, c), c)).toBe(BigInt(Math.abs(v)));
    }
  });

  it("tidies what people type: spaces, narrow no-break spaces, a dot for the comma", () => {
    expect(normalizeEntry("25 000")).toBe("25000");
    expect(normalizeEntry("1 000 000")).toBe("1000000");
    expect(normalizeEntry("12.5")).toBe("12,5");
  });
});
