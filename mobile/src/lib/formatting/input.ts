/** Mobile-only input helpers (not copied from the web). */

/** "JJ/MM/AAAA" (or "JJ-MM-AAAA", "JJ.MM.AAAA") → "AAAA-MM-JJ"; null when it is not a real calendar date. */
export function parseFrenchDate(input: string): string | null {
  const m = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\s*$/.exec(input);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Local calendar day (the person's "today"), as "JJ/MM/AAAA". */
export function frenchDay(d: Date): string {
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

/** Local calendar day as ISO "AAAA-MM-JJ" (toISOString would shift it to UTC). */
export function localIsoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
