/**
 * Local preview of a CSV file's header and first rows, so the person can map columns before uploading.
 * Runs entirely in the browser on the first 64 KB; the backend remains the only parser that counts.
 */
export interface CsvPreview {
  delimiter: string;
  headers: string[];
  rows: string[][];
}

const DELIMS = [",", ";", "\t", "|"] as const;

/** RFC 4180-style split of one line (quotes, doubled quotes). Multi-line quoted fields are out of scope here. */
export function splitLine(line: string, d: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === d) { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/** Same rule as the backend's auto-detection: the delimiter that splits the header into the most columns. */
export function detectDelimiter(headerLine: string): string {
  let best: string = ",";
  let bestCount = 1;
  for (const d of DELIMS) {
    const n = splitLine(headerLine, d).length;
    if (n > bestCount) { best = d; bestCount = n; }
  }
  return best;
}

export function parsePreview(text: string, delimiter?: string, maxRows = 5): CsvPreview {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const head = lines[0] ?? "";
  const d = delimiter ?? detectDelimiter(head);
  return { delimiter: d, headers: splitLine(head, d), rows: lines.slice(1, 1 + maxRows).map((l) => splitLine(l, d)) };
}

export async function previewFile(file: File, encoding: "UTF-8" | "WINDOWS-1252", delimiter?: string): Promise<CsvPreview> {
  const buf = await file.slice(0, 64 * 1024).arrayBuffer();
  const text = new TextDecoder(encoding === "UTF-8" ? "utf-8" : "windows-1252").decode(buf);
  // Drop a possibly truncated last line.
  const cut = text.length === 64 * 1024 ? text.slice(0, text.lastIndexOf("\n")) : text;
  return parsePreview(cut, delimiter);
}

/** The mapping the backend kept from the last accepted import of an account. */
export interface RememberedMapping {
  bookingDate?: string | null; valueDate?: string | null; amount?: string | null; debit?: string | null; credit?: string | null;
  currency?: string | null; description?: string | null; reference?: string | null; type?: string | null;
  dateFormat?: string | null; decimalSeparator?: string | null;
}
const COLUMNS = ["bookingDate", "valueDate", "amount", "debit", "credit", "currency", "description", "reference", "type"] as const;

/**
 * Columns to reuse, or null when the remembered mapping does not fit this file: one missing column is enough to drop it
 * all, because a half-applied mapping is harder to check than an empty one. Without [headers] (XLSX has no preview) the
 * names are proposed as they are.
 */
export function reuseMapping(m: RememberedMapping | null | undefined, headers: string[] | null): Record<(typeof COLUMNS)[number], string> | null {
  if (!m?.bookingDate || !m.description) return null;
  const used = COLUMNS.map((c) => m[c]).filter((v): v is string => Boolean(v));
  if (headers && !used.every((v) => headers.includes(v))) return null;
  return Object.fromEntries(COLUMNS.map((c) => [c, m[c] ?? ""])) as Record<(typeof COLUMNS)[number], string>;
}

/** Guess a mapping from common header names (French and English); the person confirms every choice. */
export function guessMapping(headers: string[]) {
  const find = (...names: string[]) => headers.find((h) => names.some((n) => h.toLowerCase().replace(/[^a-z]/g, "") === n)) ?? "";
  return {
    bookingDate: find("date", "bookingdate", "dateoperation", "dateopration", "datecomptable"),
    valueDate: find("valuedate", "datevaleur", "datedevaleur"),
    amount: find("amount", "montant"),
    debit: find("debit", "dbit", "sortie"),
    credit: find("credit", "crdit", "entree", "entre"),
    currency: find("currency", "devise"),
    description: find("description", "libelle", "libell", "label", "motif"),
    reference: find("reference", "rfrence", "ref", "transactionid", "id"),
    type: find("type", "typeoperation"),
  };
}
