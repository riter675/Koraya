"use client";
import { useId } from "react";
import { presetPeriod, type Period } from "@/lib/formatting/dates";
import { cx } from "@/lib/cx";

const PRESETS = [
  { key: "month", label: "Ce mois" },
  { key: "lastMonth", label: "Mois dernier" },
  { key: "quarter", label: "Trimestre" },
  { key: "year", label: "Année" },
] as const;

/** Period as two ISO dates (the API's `from`/`to`), with presets. The backend validates span limits. */
export function FinancialPeriodSelector({ value, onChange, className }: { value: Period; onChange: (p: Period) => void; className?: string }) {
  const id = useId();
  const active = PRESETS.find((p) => { const q = presetPeriod(p.key); return q.from === value.from && q.to === value.to; })?.key;
  const invalid = value.from > value.to;
  return (
    <fieldset className={cx("flex min-w-0 flex-wrap items-end gap-3", className)}>
      <legend className="sr-only">Période</legend>
      <div role="group" aria-label="Périodes prédéfinies" className="flex flex-wrap gap-1 rounded-second bg-ivory p-1 max-[26rem]:grid max-[26rem]:w-full max-[26rem]:grid-cols-2">
        {PRESETS.map((p) => (
          <button key={p.key} type="button" aria-pressed={active === p.key} onClick={() => onChange(presetPeriod(p.key))}
            className={cx("min-h-11 rounded-[10px] px-3 lg:min-h-9 text-sm whitespace-nowrap transition-colors duration-[var(--duration-tab)]", active === p.key ? "bg-strong font-semibold text-on-strong" : "text-ink hover:bg-surface")}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex w-full min-w-0 items-end gap-2 sm:w-auto">
        <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-none">
          <label htmlFor={`${id}-from`} className="text-xs font-medium text-muted">Du</label>
          <input id={`${id}-from`} type="date" value={value.from} max={value.to} aria-invalid={invalid || undefined}
            onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })}
            className="h-11 w-full min-w-0 rounded-sm border border-field bg-surface px-2 text-base tabular lg:text-sm" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-none">
          <label htmlFor={`${id}-to`} className="text-xs font-medium text-muted">Au</label>
          <input id={`${id}-to`} type="date" value={value.to} min={value.from} aria-invalid={invalid || undefined}
            onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })}
            className="h-11 w-full min-w-0 rounded-sm border border-field bg-surface px-2 text-base tabular lg:text-sm" />
        </div>
      </div>
      {invalid ? <p role="alert" className="w-full text-xs text-danger">La date de début doit précéder la date de fin.</p> : null}
    </fieldset>
  );
}
