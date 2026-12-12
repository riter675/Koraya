// Copied from frontend/src/lib/formatting/dates.ts. Keep both copies identical below this line (see mobile/README.md).
/** Dates: the backend sends ISO dates (yyyy-MM-dd) for bookings and ISO instants for events. */
const LOCALE = "fr-FR";
const TZ = "Africa/Lome"; // UTC+0, no DST; matches the region the product serves

const dateFmt = new Intl.DateTimeFormat(LOCALE, { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TZ });

/** A calendar date ("2026-03-04") must not shift with the viewer's time zone: parse and print it in UTC. */
export function formatDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "Non renseignée";
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? isoDate : dateFmt.format(d);
}

export function formatDateTime(instant: string | null | undefined): string {
  if (!instant) return "Non renseignée";
  const d = new Date(instant);
  return Number.isNaN(d.getTime()) ? instant : dateTimeFmt.format(d);
}

// Created on first use: React Native's Hermes engine has no Intl.RelativeTimeFormat, and the mobile app never calls this.
let rtf: Intl.RelativeTimeFormat | undefined;
export function formatRelative(instant: string | null | undefined, now = Date.now()): string {
  if (!instant) return "Non renseignée";
  rtf ??= new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });
  const diffS = Math.round((new Date(instant).getTime() - now) / 1000);
  const abs = Math.abs(diffS);
  if (abs < 60) return rtf.format(diffS, "second");
  if (abs < 3600) return rtf.format(Math.round(diffS / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diffS / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diffS / 86400), "day");
  return formatDateTime(instant);
}

/** yyyy-MM-dd for a Date, in UTC. */
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export interface Period { from: string; to: string }

/** Preset periods, computed in UTC calendar days. */
export function presetPeriod(preset: "month" | "lastMonth" | "quarter" | "year" | "last30", today = new Date()): Period {
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  const day = (yy: number, mm: number, dd: number) => isoDay(new Date(Date.UTC(yy, mm, dd)));
  switch (preset) {
    case "month": return { from: day(y, m, 1), to: day(y, m + 1, 0) };
    case "lastMonth": return { from: day(y, m - 1, 1), to: day(y, m, 0) };
    case "quarter": { const q = Math.floor(m / 3) * 3; return { from: day(y, q, 1), to: day(y, q + 3, 0) }; }
    case "year": return { from: day(y, 0, 1), to: day(y, 11, 31) };
    case "last30": return { from: isoDay(new Date(today.getTime() - 29 * 86400000)), to: isoDay(today) };
  }
}
