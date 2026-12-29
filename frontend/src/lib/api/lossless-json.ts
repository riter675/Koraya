import type { Middleware } from "openapi-fetch";

/**
 * Lossless reading of backend JSON. The backend writes 64-bit integers (minor units, Kotlin `Long`) as plain JSON
 * numbers, exactly. `JSON.parse` turns every number into an IEEE double, which is exact only up to 2^53 − 1: beyond,
 * 18 014 398 509 481 983 silently becomes 18 014 398 509 481 984. A sum of imported lines can get there (each line is
 * capped at 2^53 − 1 by the backend, a balance or a monthly total is not).
 *
 * So before parsing, every integer literal outside the safe range is rewritten as a JSON string holding the same
 * digits. Nothing is rounded, nothing is computed: the digits travel as text and become a BigInt only where they are
 * formatted (`toBigInt` in lib/formatting/money.ts). Safe integers and decimals are left exactly as they were.
 */

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

const isDigit = (c: number) => c >= 48 && c <= 57;

/** Rewrites unsafe integer literals of a JSON text as decimal strings. Text inside JSON strings is never touched. */
export function quoteUnsafeIntegers(text: string): string {
  let out = "";
  let copied = 0;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c === 34 /* " */) {
      // Skip the whole string, escapes included: digits in a description or an id are not numbers.
      i++;
      while (i < n) {
        const d = text.charCodeAt(i);
        if (d === 92 /* \ */) { i += 2; continue; }
        i++;
        if (d === 34) break;
      }
      continue;
    }
    if (c === 45 /* - */ || isDigit(c)) {
      const start = i;
      if (c === 45) i++;
      while (i < n && isDigit(text.charCodeAt(i))) i++;
      let integer = true;
      if (text[i] === ".") {
        integer = false;
        i++;
        while (i < n && isDigit(text.charCodeAt(i))) i++;
      }
      if (text[i] === "e" || text[i] === "E") {
        integer = false;
        i++;
        if (text[i] === "+" || text[i] === "-") i++;
        while (i < n && isDigit(text.charCodeAt(i))) i++;
      }
      // 2^53 − 1 has 16 digits: shorter literals are always safe, so BigInt is only built for long ones.
      const length = i - start - (c === 45 ? 1 : 0);
      if (integer && length >= 16) {
        const value = BigInt(text.slice(start, i));
        if (value > MAX_SAFE || value < -MAX_SAFE) {
          out += text.slice(copied, start) + `"${text.slice(start, i)}"`;
          copied = i;
        }
      }
      continue;
    }
    i++;
  }
  return copied === 0 ? text : out + text.slice(copied);
}

/** openapi-fetch middleware: every JSON response body goes through [quoteUnsafeIntegers] before it is parsed. */
export const losslessJson: Middleware = {
  async onResponse({ response }) {
    if (response.status === 204 || !/json/i.test(response.headers.get("content-type") ?? "")) return undefined;
    const text = await response.text();
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    return new Response(quoteUnsafeIntegers(text), { status: response.status, statusText: response.statusText, headers });
  },
};

/** An amount as a lossless client hands it over: a number when exact, its decimal string beyond 2^53 − 1. */
export type WireMinor = number | string;

/**
 * The type of a backend view once read through [losslessJson]: every `…Minor` field may be a decimal string. The
 * compiler then refuses `amountMinor > 0` or arithmetic on it; amounts go through `toBigInt` / the money formatters.
 */
export type LosslessAmounts<T> = T extends readonly (infer U)[]
  ? LosslessAmounts<U>[]
  : T extends object
    ? { [K in keyof T]: K extends `${string}Minor` ? Exclude<T[K], number> | WireMinor : LosslessAmounts<T[K]> }
    : T;
