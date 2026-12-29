/**
 * Wording and dates for Personnel screens. Nothing here touches an amount: figures are formatted by money.ts from the
 * values the backend returned.
 */
import type { AccountBalance, Operation, Transfer } from "./data";

export type Module = "sand" | "champagne" | "forest" | "night";

const TYPES: Record<string, { label: string; module: Module }> = {
  CASH: { label: "Espèces", module: "sand" },
  MOBILE_MONEY: { label: "Mobile money", module: "champagne" },
  BANK: { label: "Banque", module: "forest" },
};

/** The pocket colour and type label of an account, from its source type. */
export function accountType(sourceType: string | undefined): { label: string; module: Module } {
  return TYPES[sourceType ?? ""] ?? { label: "Autre", module: "night" };
}

/** Wallet order: mobile money, bank, cash, then the rest (as on the P2 home). */
export const TYPE_ORDER = ["MOBILE_MONEY", "BANK", "CASH"];
export const byWalletOrder = (a: AccountBalance, b: AccountBalance) =>
  rank(a.sourceType) - rank(b.sourceType) || (a.accountName ?? "").localeCompare(b.accountName ?? "", "fr");
const rank = (t: string | undefined) => { const i = TYPE_ORDER.indexOf(t ?? ""); return i < 0 ? TYPE_ORDER.length : i; };

export const currencyLabel = (code: string) => (code === "XOF" || code === "XAF" ? "FCFA" : code);

const ZONE = "Africa/Lome";
const dayFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "short" });
const shortFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "short" });
const monthFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long" });
const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);
const shift = (iso: string, days: number) => new Date(parse(iso).getTime() + days * 86_400_000).toISOString().slice(0, 10);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** « 1 déc. » */
export const shortDate = (iso: string) => shortFmt.format(parse(iso));

/** « Aujourd'hui », « Hier », « Vendredi 11 déc. » — for grouping operations by day. */
export function dayHeading(iso: string, today: string): string {
  if (iso === today) return "Aujourd'hui";
  if (iso === shift(today, -1)) return "Hier";
  return cap(dayFmt.format(parse(iso)));
}

/** The current month up to today, the period the home talks about. */
export function monthToDate(today: string): { from: string; to: string; label: string } {
  const from = `${today.slice(0, 8)}01`;
  const day = Number(today.slice(8, 10));
  const month = monthFmt.format(parse(today)).toUpperCase();
  return { from, to: today, label: day === 1 ? `${month}, LE 1ER` : `${month}, DU 1 AU ${day}` };
}

/** « Bonjour » until 18 h in Lomé, « Bonsoir » after. */
export function greeting(now: Date = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", hour12: false }).format(now));
  return hour >= 18 || hour < 4 ? "Bonsoir" : "Bonjour";
}

export type RowStatus = "cancelled" | "excluded" | null;
export const rowStatus = (op: Operation): RowStatus => (op.cancelledAt ? "cancelled" : op.excluded ? "excluded" : null);

/** The caption under an operation: category, account (when useful), origin, and its status. */
export function operationCaption(op: Operation, opts: { withAccount: boolean }): string {
  const parts = [op.categoryName ?? "Sans catégorie"];
  if (opts.withAccount && op.accountName) parts.push(op.accountName);
  parts.push(op.origin === "IMPORT" ? "importée" : "déclarée");
  const status = rowStatus(op);
  if (status === "cancelled") parts.push("annulée");
  if (status === "excluded") parts.push("exclue des totaux");
  return parts.join(" · ");
}

/** The other side of a transfer leg, named from the backend's transfer. */
export function transferCounterpart(op: Operation, transfer: Transfer | undefined): string {
  if (!transfer) return "Virement entre vos comptes";
  const isOutgoing = transfer.outgoing?.id === op.id;
  const other = isOutgoing ? transfer.incoming?.accountName : transfer.outgoing?.accountName;
  return other ? `${isOutgoing ? "Vers" : "Depuis"} ${other}` : "Virement entre vos comptes";
}

/** Groups rows by booking date, keeping the backend's order (newest first). */
export function groupByDay<T extends { bookingDate?: string }>(rows: readonly T[]): { day: string; rows: T[] }[] {
  const groups: { day: string; rows: T[] }[] = [];
  for (const r of rows) {
    const day = r.bookingDate ?? "";
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.rows.push(r); else groups.push({ day, rows: [r] });
  }
  return groups;
}

const longDayFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const stampFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: ZONE, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** « Vendredi 11 décembre 2026 », for a booking date. */
export const longDate = (iso: string) => cap(longDayFmt.format(parse(iso)));

/** « 13 déc. 2026, 18:52 » in Lomé time, for when something was recorded or changed. */
export const stamp = (isoInstant: string) => stampFmt.format(new Date(isoInstant));
