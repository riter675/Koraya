"use client";
import { useId } from "react";
import { useIndicator } from "@/lib/useIndicator";

/** One choice among a few, as radio buttons under one sliding mark. The group's name is read, not shown. */
export function Segmented<T extends string>({ label, labelledBy, value, options, onChange }: {
  label?: string; labelledBy?: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  const id = useId();
  const box = useIndicator<HTMLDivElement>(value, ".ps-segment[data-checked='true']");
  return (
    <div ref={box} role="radiogroup" aria-labelledby={labelledBy ?? id} className="ps-segmented">
      {labelledBy ? null : <span id={id} className="sr-only">{label}</span>}
      {options.map((o) => (
        <label key={o.value} className="ps-segment" data-checked={o.value === value}>
          <input type="radio" name={`${id}-choice`} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}
