import { describe, expect, it } from "vitest";
import { detectDelimiter, guessMapping, reuseMapping, parsePreview, splitLine } from "@/features/imports/csvPreview";

describe("CSV preview", () => {
  it("splits quoted fields with doubled quotes", () => {
    expect(splitLine('a;"b;c";"d ""e"""', ";")).toEqual(["a", "b;c", 'd "e"']);
  });
  it("detects the delimiter like the backend", () => {
    expect(detectDelimiter("date;montant;libelle")).toBe(";");
    expect(detectDelimiter("date\tamount\tdescription")).toBe("\t");
    expect(detectDelimiter("date,amount,description")).toBe(",");
  });
  it("parses header and rows, ignoring a BOM and blank lines", () => {
    const p = parsePreview("﻿date;montant;libelle\r\n2026-01-02;-25000;Loyer\r\n\r\n2026-01-03;150000;Vente\r\n");
    expect(p.headers).toEqual(["date", "montant", "libelle"]);
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toEqual(["2026-01-02", "-25000", "Loyer"]);
  });
  it("guesses a mapping from French headers", () => {
    const m = guessMapping(["Date opération", "Libellé", "Débit", "Crédit", "Référence"]);
    expect(m.bookingDate).toBe("Date opération");
    expect(m.description).toBe("Libellé");
    expect(m.debit).toBe("Débit");
    expect(m.credit).toBe("Crédit");
    expect(m.amount).toBe("");
  });
});

describe("mapping of the previous import", () => {
  const last = { bookingDate: "Date", description: "Libelle", amount: "Montant", reference: null, dateFormat: "dd/MM/yyyy" };
  it("is reused only when every column is in the file", () => {
    expect(reuseMapping(last, ["Date", "Libelle", "Montant", "Solde"])).toMatchObject({ bookingDate: "Date", amount: "Montant", reference: "", debit: "" });
    expect(reuseMapping(last, ["Date", "Libelle", "Debit", "Credit"])).toBeNull();
    expect(reuseMapping(last, ["date", "Libelle", "Montant"])).toBeNull();
  });
  it("is proposed as it is when the file has no preview, and nothing comes from nothing", () => {
    expect(reuseMapping(last, null)?.bookingDate).toBe("Date");
    expect(reuseMapping(null, ["Date"])).toBeNull();
    expect(reuseMapping({ amount: "Montant" }, null)).toBeNull();
  });
});
