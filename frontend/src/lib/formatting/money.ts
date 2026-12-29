/**
 * Money is carried as integer minor units plus an ISO 4217 code, exactly as the API sends it (`amountMinor`,
 * `currency`). Nothing here uses floating-point arithmetic: conversions go through BigInt and decimal strings,
 * and Intl formats the decimal string itself (exact, no rounding through Number).
 */

/**
 * An amount of minor units as code may hold it: a JSON number (exact up to 2^53 − 1), a BigInt, or the decimal
 * string a lossless reader keeps for larger integers (lib/api/lossless-json.ts). Never a fraction.
 */
export type Minor = number | bigint | string;

export interface Money {
  amountMinor: Minor;
  currency: string;
}

const LOCALE = "fr-FR";
const digitsCache = new Map<string, number>();

/** ISO 4217 minor digits, as the backend applies them (Java `Currency.defaultFractionDigits`). XOF/XAF → 0. */
export function minorDigits(currency: string): number {
  const code = currency.toUpperCase();
  const cached = digitsCache.get(code);
  if (cached !== undefined) return cached;
  if (!/^[A-Z]{3}$/.test(code)) throw new RangeError(`Invalid currency code: ${currency}`);
  const digits = new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
  digitsCache.set(code, digits);
  return digits;
}

/**
 * JSON numbers are exact only up to 2^53 − 1; a larger number has already lost digits and is refused, never shown.
 * Beyond that range an amount arrives as its decimal string (lossless reader) and is converted exactly.
 */
export function toBigInt(value: Minor): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "string") {
    if (!/^-?\d+$/.test(value)) throw new RangeError(`Amount ${JSON.stringify(value)} is not an integer of minor units`);
    return BigInt(value);
  }
  if (!Number.isSafeInteger(value)) throw new RangeError(`Amount ${value} is not an exact integer of minor units`);
  return BigInt(value);
}

/** Exact decimal string: (12345, 2) → "123.45"; (-5, 2) → "-0.05"; (25000, 0) → "25000". */
export function toDecimalString(amountMinor: Minor, digits: number): string {
  const v = toBigInt(amountMinor);
  const negative = v < 0n;
  const abs = negative ? -v : v;
  if (digits === 0) return (negative ? "-" : "") + abs.toString();
  const base = 10n ** BigInt(digits);
  const int = abs / base;
  const frac = (abs % base).toString().padStart(digits, "0");
  return `${negative ? "-" : ""}${int}.${frac}`;
}

const formatters = new Map<string, Intl.NumberFormat>();
function formatter(currency: string, display: "symbol" | "code", signed: boolean): Intl.NumberFormat {
  const key = `${currency}|${display}|${signed}`;
  let f = formatters.get(key);
  if (!f) {
    const digits = minorDigits(currency);
    f = new Intl.NumberFormat(LOCALE, {
      style: "currency",
      currency,
      currencyDisplay: display,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      signDisplay: signed ? "exceptZero" : "auto",
    });
    formatters.set(key, f);
  }
  return f;
}

export interface FormatOptions {
  /** Show "+" on positive values (credits). */
  signed?: boolean;
  /** "code" prints XOF instead of "F CFA". */
  display?: "symbol" | "code";
}

/** "25 000 F CFA", "−1 500,50 €". Intl.NumberFormat formats decimal strings exactly (ECMA-402 NumberFormat v3). */
export function formatMoney(amountMinor: Minor, currency: string, opts: FormatOptions = {}): string {
  const code = currency.toUpperCase();
  const decimal = toDecimalString(amountMinor, minorDigits(code));
  return formatter(code, opts.display ?? "symbol", opts.signed ?? false).format(decimal as unknown as number);
}

/** Amount without currency, for aligned table columns where the currency is shown once in the header. */
export function formatAmount(amountMinor: Minor, currency: string, opts: { signed?: boolean } = {}): string {
  const digits = minorDigits(currency);
  const decimal = toDecimalString(amountMinor, digits);
  return new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: opts.signed ? "exceptZero" : "auto",
  }).format(decimal as unknown as number);
}

export class MoneyParseError extends Error {
  constructor(message: string, readonly code: "EMPTY" | "INVALID" | "TOO_MANY_DECIMALS" | "TOO_LARGE") {
    super(message);
  }
}

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

/**
 * Parses what a person types ("25 000", "1 234,56", "1234.56", "-12") into minor units for [currency].
 * Accepts space / narrow no-break space / dot / apostrophe as group separators when unambiguous and "," or "." as
 * the decimal mark. Rejects more decimals than the currency allows instead of rounding.
 */
export function parseMoney(input: string, currency: string): bigint {
  const digits = minorDigits(currency);
  let s = input.trim().replace(/[\s  ']/g, "");
  if (s === "") throw new MoneyParseError("Montant vide", "EMPTY");
  let negative = false;
  if (s.startsWith("-") || s.startsWith("−")) {
    negative = true;
    s = s.slice(1);
  }
  const marks = s.match(/[.,]/g) ?? [];
  let intPart = s;
  let fracPart = "";
  if (marks.length > 0) {
    const last = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
    const lastMark = s[last];
    const sameMarkCount = marks.filter((m) => m === lastMark).length;
    // "1.234.567" → grouping only; "1.234,56" → "," decimal; "1234.5" → "." decimal.
    const isDecimal = sameMarkCount === 1 && !(marks.length > 1 && marks.every((m) => m === lastMark));
    if (isDecimal) {
      intPart = s.slice(0, last).replace(/[.,]/g, "");
      fracPart = s.slice(last + 1);
    } else {
      intPart = s.replace(/[.,]/g, "");
    }
  }
  if (!/^\d+$/.test(intPart) || (fracPart !== "" && !/^\d+$/.test(fracPart))) {
    throw new MoneyParseError("Montant invalide", "INVALID");
  }
  if (fracPart.length > digits) {
    throw new MoneyParseError(
      digits === 0 ? `${currency} ne comporte pas de décimales` : `${currency} admet au plus ${digits} décimales`,
      "TOO_MANY_DECIMALS",
    );
  }
  const minor = BigInt(intPart) * 10n ** BigInt(digits) + BigInt((fracPart || "0").padEnd(digits, "0") || "0");
  if (minor > MAX_SAFE) throw new MoneyParseError("Montant trop élevé", "TOO_LARGE");
  return negative ? -minor : minor;
}

/** Sum of amounts of ONE currency. Mixing currencies is a programming error, never silently converted. */
export function sumMinor(items: Money[], currency: string): bigint {
  return items.reduce((acc, m) => {
    if (m.currency.toUpperCase() !== currency.toUpperCase()) {
      throw new Error(`Cannot add ${m.currency} to ${currency} without an explicit conversion source`);
    }
    return acc + toBigInt(m.amountMinor);
  }, 0n);
}

/** For the API: minor units must travel as JSON numbers; refuse values JSON cannot carry exactly. */
export function toApiMinor(value: bigint): number {
  if (value > MAX_SAFE || value < -MAX_SAFE) throw new RangeError("Amount exceeds the exact JSON integer range");
  return Number(value);
}

/** Ratio for progress bars only (display), computed in integers then converted once. */
export function ratio(part: Minor, whole: Minor): number {
  const w = toBigInt(whole);
  if (w === 0n) return 0;
  return Number((toBigInt(part) * 10000n) / w) / 10000;
}

/**
 * Some endpoints (expenses, budgets) take the amount as a JSON decimal in major units (Java BigDecimal), e.g.
 * 1234.56 EUR. Converting to a JS number could lose digits, so the exact decimal is written into the JSON text.
 * Put `decimalToken(minor, currency)` where the number goes and send the body with `decimalBodySerializer`.
 * The marker starts with a NUL character, which JSON.stringify escapes as \u0000 and user text never contains.
 */
const DEC_MARK = "\u0000dec:";
// Matches the escaped form JSON.stringify produces: a backslash followed by "u0000".
const DEC_TOKEN = /"\\u0000dec:(-?\d+(?:\.\d+)?)"/g;

export function decimalToken(amountMinor: Minor, currency: string): number {
  return `${DEC_MARK}${toDecimalString(amountMinor, minorDigits(currency))}` as unknown as number;
}

export function decimalBodySerializer(body: unknown): string {
  return JSON.stringify(body).replace(DEC_TOKEN, "$1");
}

/** The currency as people read it next to an amount: "F CFA" for XOF, "€" for EUR. */
export function currencySymbol(currency: string): string {
  const code = currency.toUpperCase();
  return formatter(code, "symbol", false).formatToParts(0).find((p) => p.type === "currency")?.value ?? code;
}
