import { describe, expect, it } from "vitest";
import type { Operation, Transfer } from "./data";
import { accountType, byWalletOrder, dayHeading, groupByDay, monthToDate, operationCaption, transferCounterpart } from "./present";
import { collapseTransferLegs } from "./screens/Home";

const op = (o: Partial<Operation>): Operation => ({ id: "o", amountMinor: -100, currency: "XOF", origin: "MANUAL", ...o }) as Operation;

describe("present", () => {
  it("names days relative to Lomé's today, across a month boundary", () => {
    expect(dayHeading("2026-12-14", "2026-12-14")).toBe("Aujourd'hui");
    expect(dayHeading("2026-12-13", "2026-12-14")).toBe("Hier");
    expect(dayHeading("2026-12-11", "2026-12-14")).toBe("Vendredi 11 déc.");
    expect(dayHeading("2026-11-30", "2026-12-01")).toBe("Hier");
  });

  it("frames the month to date from the first of the month", () => {
    expect(monthToDate("2026-12-14")).toEqual({ from: "2026-12-01", to: "2026-12-14", label: "DÉCEMBRE, DU 1 AU 14" });
    expect(monthToDate("2026-03-01").label).toBe("MARS, LE 1ER");
  });

  it("groups consecutive rows by booking date, keeping the backend's order", () => {
    const rows = [op({ id: "a", bookingDate: "2026-12-11" }), op({ id: "b", bookingDate: "2026-12-11" }), op({ id: "c", bookingDate: "2026-12-09" })];
    expect(groupByDay(rows).map((g) => [g.day, g.rows.map((r) => r.id)])).toEqual([["2026-12-11", ["a", "b"]], ["2026-12-09", ["c"]]]);
  });

  it("says what an operation is, including that it counts nowhere", () => {
    expect(operationCaption(op({ categoryName: "Santé", origin: "IMPORT", excluded: true }), { withAccount: false })).toBe("Santé · importée · exclue des totaux");
    expect(operationCaption(op({ accountName: "Banque", cancelledAt: "2026-12-12T10:00:00Z" }), { withAccount: true })).toBe("Sans catégorie · Banque · déclarée · annulée");
  });

  it("names the other side of a transfer leg from the backend's transfer", () => {
    const t = { id: "t", outgoing: { id: "out", accountName: "Banque" }, incoming: { id: "in", accountName: "Mobile money" }, feeMinor: 500 } as Transfer;
    expect(transferCounterpart(op({ id: "out", transferId: "t" }), t)).toBe("Vers Mobile money");
    expect(transferCounterpart(op({ id: "in", transferId: "t" }), t)).toBe("Depuis Banque");
    expect(transferCounterpart(op({ id: "in", transferId: "t" }), undefined)).toBe("Virement entre vos comptes");
  });

  it("orders the wallet mobile money, bank, cash, then the rest; unknown types get the night pocket", () => {
    const names = [{ sourceType: "OTHER", accountName: "EUR" }, { sourceType: "CASH", accountName: "Espèces" }, { sourceType: "MOBILE_MONEY", accountName: "Flooz" }, { sourceType: "BANK", accountName: "Banque" }]
      .sort(byWalletOrder).map((a) => a.accountName);
    expect(names).toEqual(["Flooz", "Banque", "Espèces", "EUR"]);
    expect(accountType("OTHER")).toEqual({ label: "Autre", module: "night" });
  });

  it("shows a transfer once on the home: the incoming leg goes when its outgoing leg is listed", () => {
    const transfers = new Map([["t", { outgoing: { id: "out" } }]]);
    const rows = [op({ id: "in", transferId: "t" }), op({ id: "out", transferId: "t" }), op({ id: "x" })];
    expect(collapseTransferLegs(rows, transfers).map((r) => r.id)).toEqual(["out", "x"]);
    // Only the incoming leg on the page: it stays (nothing silently disappears).
    expect(collapseTransferLegs([op({ id: "in", transferId: "t" })], transfers).map((r) => r.id)).toEqual(["in"]);
  });
});
