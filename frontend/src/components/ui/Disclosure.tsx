"use client";
import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cx } from "@/lib/cx";

/**
 * Optional fields, folded until asked for. They stay mounted, so nothing typed is lost; `forceOpen` keeps the block open
 * while one of its fields has an error, which must never be hidden.
 */
export function Disclosure({ title, hint, forceOpen = false, children, className }: { title: string; hint?: ReactNode; forceOpen?: boolean; children: ReactNode; className?: string }) {
  const [chosen, setChosen] = useState(false);
  const id = useId();
  const open = chosen || forceOpen;
  return (
    <div className={cx("rounded-md border border-line", className)}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setChosen(!open)}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-md px-4 py-3 text-left text-sm hover:bg-canvas">
        <span><span className="font-semibold text-navy">{title}</span>{hint ? <span className="mt-0.5 block text-xs text-muted">{hint}</span> : null}</span>
        <ChevronDown aria-hidden className={cx("size-4 shrink-0 text-muted transition-transform duration-[var(--duration-micro)]", open && "rotate-180")} />
      </button>
      <div id={id} className={cx("grid gap-5 border-t border-line p-4 md:grid-cols-2", !open && "hidden")}>{children}</div>
    </div>
  );
}
