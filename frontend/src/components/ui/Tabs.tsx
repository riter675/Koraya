"use client";
import { useRef, type KeyboardEvent } from "react";
import { cx } from "@/lib/cx";

/**
 * ARIA tabs (automatic activation): one tab stop, arrow keys / Home / End move and activate. The panel is rendered
 * by the caller with role="tabpanel", id `${idPrefix}-panel` and aria-labelledby the selected tab.
 */
export function Tabs<K extends string>({ tabs, value, onChange, label, idPrefix }: {
  tabs: readonly { key: K; label: string }[]; value: K; onChange: (k: K) => void; label: string; idPrefix: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKey(e: KeyboardEvent, i: number) {
    const last = tabs.length - 1;
    const next = e.key === "ArrowRight" ? (i === last ? 0 : i + 1) : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : null;
    if (next === null) return;
    e.preventDefault();
    refs.current[next]?.focus();
    onChange(tabs[next]!.key);
  }
  return (
    <div role="tablist" aria-label={label} className="mb-4 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t, i) => (
        <button key={t.key} ref={(el) => { refs.current[i] = el; }} role="tab" type="button" id={`${idPrefix}-tab-${t.key}`}
          aria-selected={value === t.key} aria-controls={`${idPrefix}-panel`} tabIndex={value === t.key ? 0 : -1}
          onClick={() => onChange(t.key)} onKeyDown={(e) => onKey(e, i)}
          className={cx("-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-[var(--duration-transition)]", value === t.key ? "border-forest text-navy" : "border-transparent text-muted hover:text-navy")}>
          {t.label}
        </button>
      ))}
    </div>
  );
}
