import { formatMoney, minorDigits, toBigInt, type Minor } from "@/lib/formatting/money";

/**
 * Personnel money display. Formatting only: every figure shown comes from the backend (P3 amendment 3), this file
 * never adds, subtracts or converts amounts. fr-FR grouping uses the narrow no-break space (U+202F); the CFA franc
 * is written « FCFA », as people in the zone write it.
 */
export function formatPersonalMoney(amountMinor: Minor, currency: string, opts: { signed?: boolean } = {}): string {
  const text = formatMoney(amountMinor, currency, { signed: opts.signed, display: "symbol" });
  return text.replace(/F\s?CFA/u, "FCFA").replace(/-/u, "−");
}

/** Direction of a backend amount, for colour and sign: never recomputed, only read. */
export function direction(amountMinor: Minor): "in" | "out" | "zero" {
  const v = toBigInt(amountMinor);
  return v > 0n ? "in" : v < 0n ? "out" : "zero";
}

// ------------------------------------------------------------------ keypad entry

/**
 * What the keypad holds: the digits typed, as text, and nothing else. It becomes minor units only through
 * [entryToMinor], with exact integer arithmetic (no floating point). The sign comes from the chosen kind
 * (Dépense / Entrée), never from the keypad.
 */
export type KeypadKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "000" | "," | "back";

/**
 * Largest amount the web lets anyone type or send, in minor units, inclusive: 10^15 (10 000 milliards de FCFA).
 *
 * The backend's own limit for what a person enters: `DeclaredTransactionService.MAX_AMOUNT` = 10^15, applied to declared
 * operations, transfers and balance declarations. It is below Number.MAX_SAFE_INTEGER (2^53 − 1 ≈ 9.007 × 10^15), so
 * every amount the web sends is an exact JSON number.
 *
 * What the web READS can be larger: an imported line may reach 2^53 − 1 (`Money.MAX_EXACT_MINOR`) and a balance or a
 * total sums many lines with no such cap. Those are read without loss by the Personnel client (lib/api/lossless-json.ts)
 * and formatted from BigInt.
 */
export const MAX_ENTRY_MINOR = 10n ** 15n;

/** True when |amount| is within the web's entry limit (so also a safe integer). */
export const withinEntryLimit = (minor: bigint): boolean => minor <= MAX_ENTRY_MINOR && minor >= -MAX_ENTRY_MINOR;

/**
 * The only way the web turns a typed amount into the number sent to the backend. Refuses, rather than rounds: a value
 * outside the entry limit or not exactly representable as a JavaScript number throws a RangeError.
 */
export function toApiMinor(minor: bigint): number {
  if (typeof minor !== "bigint") throw new TypeError("toApiMinor expects a bigint");
  if (!withinEntryLimit(minor)) throw new RangeError(`Amount out of range: ${minor} minor units`);
  const n = Number(minor);
  if (!Number.isSafeInteger(n) || BigInt(n) !== minor) throw new RangeError(`Amount is not a safe integer: ${minor}`);
  return n;
}

export function pressKey(entry: string, key: KeypadKey, currency: string): string {
  const digits = minorDigits(currency);
  if (key === "back") return entry.slice(0, -1);
  if (key === ",") {
    if (digits === 0 || entry.includes(",")) return entry;
    return entry === "" ? "0," : `${entry},`;
  }
  const [, frac] = entry.split(",");
  if (frac !== undefined && frac.length + key.length > digits) return entry;
  let next = entry === "0" ? key : entry + key;
  if (/^0+\d/.test(next)) next = next.replace(/^0+(?=\d)/, "");
  if (next.replace(",", "") === "" ) return entry;
  try {
    if (!withinEntryLimit(entryToMinor(next, currency))) return entry;
  } catch {
    return entry;
  }
  return next;
}

/** "25000" → 25000n (XOF); "12,5" → 1250n (EUR). Throws on anything else. */
export function entryToMinor(entry: string, currency: string): bigint {
  const digits = minorDigits(currency);
  if (!/^\d+(,\d*)?$/.test(entry)) throw new RangeError("Invalid entry");
  const [int = "0", frac = ""] = entry.split(",");
  if (frac.length > digits) throw new RangeError("Too many decimals");
  return BigInt(int) * 10n ** BigInt(digits) + BigInt(frac.padEnd(digits, "0") || "0");
}
