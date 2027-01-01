"use client";
import { Check, Copy, X } from "lucide-react";
import { useCopy } from "@/lib/useCopy";

/** A reference or identifier in IBM Plex Mono, truncated visually but copyable in full. */
export function TransactionReference({ value, label = "Référence", truncate = 18 }: { value: string | null | undefined; label?: string; truncate?: number }) {
  const { state, copy } = useCopy();
  if (!value) return <span className="text-muted">Aucune</span>;
  const short = value.length > truncate ? `${value.slice(0, truncate - 6)}…${value.slice(-5)}` : value;
  return (
    <span className="inline-flex items-center gap-1 font-mono text-xs text-ink">
      <span title={value}>{short}</span>
      <button
        type="button"
        onClick={() => void copy(value)}
        className="k-hit inline-flex size-6 items-center justify-center rounded-xs text-muted hover:bg-canvas hover:text-navy" /* drawn at 24 px, touched at 44 px */
        aria-label={state === "copied" ? `${label} copiée` : state === "failed" ? `Copie impossible : ${label.toLowerCase()} ${value}` : `Copier ${label.toLowerCase()} ${value}`}
      >
        {state === "copied" ? <Check aria-hidden className="size-3.5" /> : state === "failed" ? <X aria-hidden className="size-3.5 text-danger" /> : <Copy aria-hidden className="size-3.5" />}
      </button>
      <span role="status" className={state === "failed" ? "font-sans text-danger" : "sr-only"}>{state === "failed" ? "Copie impossible" : state === "copied" ? `${label} copiée` : ""}</span>
    </span>
  );
}
