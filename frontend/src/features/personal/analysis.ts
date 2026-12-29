/**
 * Analyse (lot P3.5): periods and chart geometry. Nothing here produces a figure that is shown as money: every amount
 * on the screen is a value `personal-analytics` or `personal-overview` returned (P3 amendment 3, decision D2).
 *
 * Two kinds of arithmetic happen here, both on things that are not money:
 * - calendar arithmetic on dates (which month, which days);
 * - geometry: how long a bar is, how dark a calendar day is. It is a ratio of two backend amounts, computed exactly with
 *   BigInt and only then turned into a fraction for drawing, so it stays right beyond 2^53. It never reaches the text.
 */
import { toBigInt, type Minor } from "@/lib/formatting/money";

const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** "2026-12" for a date "2026-12-14". */
export const monthOf = (day: string) => day.slice(0, 7);

/** The month [n] months after [month] (n may be negative). */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return iso(d).slice(0, 7);
}

const lastDay = (month: string) => iso(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)));

/** A month from the URL, or the current month when it is missing, malformed or in the future. */
export function parseMonth(value: string | string[] | undefined, today: string): string {
  const v = Array.isArray(value) ? value[0] : value;
  const current = monthOf(today);
  if (!v || !MONTH.test(v) || v > current || v < "2000-01") return current;
  return v;
}

export interface MonthPeriod {
  month: string;
  from: string;
  /** The last day of the month, or today for the current month. */
  to: string;
  /** The month is not over yet: compared with full months, it is marked as such. */
  partial: boolean;
}

export function monthPeriod(month: string, today: string): MonthPeriod {
  const end = lastDay(month);
  const partial = end > today;
  return { month, from: `${month}-01`, to: partial ? today : end, partial };
}

/** The six months ending with [month], for the month strip (one backend call: `byMonth`). */
export function sixMonths(month: string, today: string): { from: string; to: string; months: string[] } {
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  return { from: `${months[0]}-01`, to: monthPeriod(month, today).to, months };
}

const monthLong = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" });
const monthShort = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "short" });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** « Décembre 2026 » */
export const monthTitle = (month: string) => cap(monthLong.format(parse(`${month}-01`)));
/** « déc. » */
export const monthAbbr = (month: string) => monthShort.format(parse(`${month}-01`));

/** The label above the month card: « DÉCEMBRE 2026, DU 1 AU 14 » for a partial month, « NOVEMBRE 2026 » otherwise. */
export function periodLabel(p: MonthPeriod): string {
  const title = monthTitle(p.month).toUpperCase();
  if (!p.partial) return title;
  const day = Number(p.to.slice(8, 10));
  return day === 1 ? `${title}, LE 1ER` : `${title}, DU 1 AU ${day}`;
}

/** Monday-first weeks of the month; `null` pads the days before the 1st and after the last day. */
export function calendarWeeks(month: string): (string | null)[][] {
  const first = parse(`${month}-01`);
  const lead = (first.getUTCDay() + 6) % 7;
  const days = Number(lastDay(month).slice(8, 10));
  const cells: (string | null)[] = [...Array<null>(lead).fill(null)];
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

// ------------------------------------------------------------------ geometry

/** The largest of backend amounts, compared exactly (no addition). 0n for an empty list. */
export function largest(values: readonly Minor[]): bigint {
  let max = 0n;
  for (const v of values) { const b = toBigInt(v); const a = b < 0n ? -b : b; if (a > max) max = a; }
  return max;
}

/**
 * |value| / max, between 0 and 1, for drawing only. Computed in BigInt to 1/10 000, then made a number: exact enough
 * for pixels at any size, and never used as an amount.
 */
export function share(value: Minor, max: bigint): number {
  if (max <= 0n) return 0;
  const v = toBigInt(value);
  const a = v < 0n ? -v : v;
  return Number((a * 10_000n) / max) / 10_000;
}

/** How dark a calendar day is: 0 for no expense, then 1–4 by share of the month's largest day. */
export function heatLevel(value: Minor, max: bigint): 0 | 1 | 2 | 3 | 4 {
  // Any expense shows, however small next to the largest day (the ratio alone would round it to nothing).
  if (toBigInt(value) === 0n || max <= 0n) return 0;
  return Math.min(4, Math.max(1, Math.ceil(share(value, max) * 4))) as 1 | 2 | 3 | 4;
}
