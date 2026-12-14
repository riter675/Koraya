/**
 * Historique (lot P3.4): the filter a person sets, kept in the URL so that coming back from an operation shows the
 * same list. Every filter is applied by the backend (`GET /transactions`); the client never filters, sorts or counts
 * rows itself, so the count shown is always the backend's.
 *
 * URL parameters are French, short and validated: an unknown value is ignored, never sent.
 */
import { minorDigits, toBigInt, type Minor } from "@/lib/formatting/money";

export type HistoryKind = "all" | "out" | "in";
export type HistoryState = "all" | "counted" | "excluded" | "cancelled";

export interface HistoryFilter {
  /** Free text, searched by the backend in the label and references (ILIKE, wildcards escaped server-side). */
  q: string;
  accountId: string | null;
  kind: HistoryKind;
  state: HistoryState;
  /** A category id, or "none" for operations without a category (set from the analysis, P3.5). */
  category: string | null;
  /** Booking dates, inclusive (set from the analysis: a month, or one day of the calendar). */
  from: string | null;
  to: string | null;
}

export const EMPTY_FILTER: HistoryFilter = { q: "", accountId: null, kind: "all", state: "all", category: null, from: null, to: null };
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** Longest search sent; the field itself stops there too. */
export const MAX_QUERY = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const KIND_PARAM: Record<Exclude<HistoryKind, "all">, string> = { out: "sorties", in: "entrees" };
const STATE_PARAM: Record<Exclude<HistoryState, "all">, string> = { counted: "comptees", excluded: "exclues", cancelled: "annulees" };
const invert = <K extends string>(m: Record<K, string>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k])) as Record<string, K>;
const KIND_OF = invert(KIND_PARAM);
const STATE_OF = invert(STATE_PARAM);

type Params = Record<string, string | string[] | undefined> | URLSearchParams;
const read = (p: Params, key: string): string | undefined => {
  const v = p instanceof URLSearchParams ? p.get(key) ?? undefined : p[key];
  return Array.isArray(v) ? v[0] : v;
};

/** From the page's search params; anything malformed falls back to « no filter » for that field. */
export function parseHistoryFilter(params: Params): HistoryFilter {
  const q = (read(params, "q") ?? "").slice(0, MAX_QUERY);
  const account = read(params, "compte");
  const category = read(params, "categorie");
  const day = (key: string) => { const v = read(params, key); return v && DAY.test(v) ? v : null; };
  let from = day("du");
  let to = day("au");
  if (from && to && from > to) { from = null; to = null; }
  return {
    q,
    accountId: account && UUID.test(account) ? account.toLowerCase() : null,
    kind: KIND_OF[read(params, "sens") ?? ""] ?? "all",
    state: STATE_OF[read(params, "etat") ?? ""] ?? "all",
    category: category === "sans" ? "none" : category && UUID.test(category) ? category.toLowerCase() : null,
    from,
    to,
  };
}

/** The URL query for a filter (empty when nothing is set), in a stable order. */
export function historySearch(f: HistoryFilter): string {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.accountId) p.set("compte", f.accountId);
  if (f.kind !== "all") p.set("sens", KIND_PARAM[f.kind]);
  if (f.state !== "all") p.set("etat", STATE_PARAM[f.state]);
  if (f.category) p.set("categorie", f.category === "none" ? "sans" : f.category);
  if (f.from) p.set("du", f.from);
  if (f.to) p.set("au", f.to);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export interface HistoryQuery {
  q?: string;
  accountId?: string;
  direction?: "CREDIT" | "DEBIT";
  excluded?: boolean;
  cancelled?: boolean;
  categoryId?: string;
  uncategorized?: boolean;
  from?: string;
  to?: string;
}

/**
 * The backend parameters for a filter. States map onto the backend's own flags:
 * - « comptées »: `excluded=false` (a cancelled operation is always excluded too, D1);
 * - « exclues »: excluded but not cancelled;
 * - « annulées »: `cancelled=true`.
 */
export function historyQuery(f: HistoryFilter): HistoryQuery {
  const q: HistoryQuery = {};
  const text = f.q.trim();
  if (text) q.q = text;
  if (f.accountId) q.accountId = f.accountId;
  if (f.kind === "out") q.direction = "DEBIT";
  if (f.kind === "in") q.direction = "CREDIT";
  if (f.state === "counted") q.excluded = false;
  if (f.state === "excluded") { q.excluded = true; q.cancelled = false; }
  if (f.state === "cancelled") q.cancelled = true;
  if (f.category === "none") q.uncategorized = true;
  else if (f.category) q.categoryId = f.category;
  if (f.from) q.from = f.from;
  if (f.to) q.to = f.to;
  return q;
}

export const isFiltered = (f: HistoryFilter) => historySearch(f) !== "";

/** The history link for one line of the analysis: what the backend counted there, over the same period. */
export function historyHref(f: Partial<HistoryFilter>): string {
  return `/app/personnel/historique${historySearch({ ...EMPTY_FILTER, ...f })}`;
}

// ------------------------------------------------------------------ amount fields of the edit forms

/**
 * The text an amount field starts with, for a backend amount: its absolute value in the currency's units, with a
 * decimal comma ("25000", "12,50"). Exact, from BigInt: an imported line beyond 2^53 stays exact here too.
 */
export function minorToEntry(amountMinor: Minor, currency: string): string {
  const v = toBigInt(amountMinor);
  const abs = v < 0n ? -v : v;
  const digits = minorDigits(currency);
  if (digits === 0) return abs.toString();
  const s = abs.toString().padStart(digits + 1, "0");
  return `${s.slice(0, -digits)},${s.slice(-digits)}`;
}

/** What a person types in an amount field, tidied for [entryToMinor]: spaces dropped, a dot read as the comma. */
export const normalizeEntry = (text: string) => text.replace(/[\s  ]/gu, "").replace(".", ",");
