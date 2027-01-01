"use client";
import { useRef, type KeyboardEvent } from "react";
import { cx } from "@/lib/cx";
import { useIndicator } from "@/lib/useIndicator";

/**
 * ARIA tabs (automatic activation): one tab stop, arrow keys / Home / End move and activate. The panel is rendered
 * by the caller with role="tabpanel", id `${idPrefix}-panel` and aria-labelledby the selected tab.
 */
export function Tabs<K extends string>({ tabs, value, onChange, label, idPrefix }: {
  tabs: readonly { key: K; label: string; count?: number }[]; value: K; onChange: (k: K) => void; label: string; idPrefix: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const list = useIndicator<HTMLDivElement>(value, '[aria-selected="true"]');
  function onKey(e: KeyboardEvent, i: number) {
    const last = tabs.length - 1;
    const next = e.key === "ArrowRight" ? (i === last ? 0 : i + 1) : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : null;
    if (next === null) return;
    e.preventDefault();
    refs.current[next]?.focus();
    onChange(tabs[next]!.key);
  }
  return (
    <div ref={list} role="tablist" aria-label={label} className="k-tabs mb-5 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t, i) => (
        <button key={t.key} ref={(el) => { refs.current[i] = el; }} role="tab" type="button" id={`${idPrefix}-tab-${t.key}`}
          aria-selected={value === t.key} aria-controls={`${idPrefix}-panel`} tabIndex={value === t.key ? 0 : -1}
          onClick={() => onChange(t.key)} onKeyDown={(e) => onKey(e, i)}
          className={cx("min-h-11 px-4 py-2 text-sm whitespace-nowrap transition-colors duration-[var(--duration-tab)]", value === t.key ? "font-bold text-navy" : "font-medium text-muted hover:text-navy")}>
          {t.label}{t.count !== undefined ? <span className="tabular"> ({t.count.toLocaleString("fr-FR")})</span> : null}
        </button>
      ))}
    </div>
  );
}
