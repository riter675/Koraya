"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** A reference or identifier in IBM Plex Mono, truncated visually but copyable in full. */
export function TransactionReference({ value, label = "Référence", truncate = 18 }: { value: string | null | undefined; label?: string; truncate?: number }) {
  const [copied, setCopied] = useState(false);
  if (!value) return <span className="text-muted">Aucune</span>;
  const short = value.length > truncate ? `${value.slice(0, truncate - 6)}…${value.slice(-5)}` : value;
  return (
    <span className="inline-flex items-center gap-1 font-mono text-xs text-ink">
      <span title={value}>{short}</span>
      <button
        type="button"
        onClick={() => { void navigator.clipboard?.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }}
        className="k-hit inline-flex size-6 items-center justify-center rounded-xs text-muted hover:bg-canvas hover:text-navy" /* drawn at 24 px, touched at 44 px */
        aria-label={copied ? `${label} copiée` : `Copier ${label.toLowerCase()} ${value}`}
      >
        {copied ? <Check aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}
      </button>
    </span>
  );
}
