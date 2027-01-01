"use client";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Button } from "./Button";
import { CountBadge } from "./CountBadge";

/**
 * Secondary filters of a list. On phones they stay folded behind one button that says how many are active, so the list
 * itself is on the first screen; from the md breakpoint they are always open. The reset is there whenever it does something.
 */
export function Filters({ active, onReset, children, className }: { active: number; onReset: () => void; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className ?? "mb-5"}>
      <div className={cx("flex flex-wrap items-center gap-2", active === 0 && "md:hidden")}>
        <Button variant="secondary" size="sm" className="md:hidden" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
          <CountBadge count={active} className={active > 0 ? "mr-1.5" : undefined}><SlidersHorizontal aria-hidden className="size-4" /></CountBadge>Filtres{active > 0 ? <>{" "}<span className="sr-only">({active})</span></> : null}
          <ChevronDown aria-hidden className={cx("size-4 transition-transform duration-[var(--duration-micro)]", open && "rotate-180")} />
        </Button>
        {active > 0 ? <Button variant="ghost" size="sm" onClick={onReset}><X aria-hidden className="size-4" />Effacer les filtres</Button> : null}
      </div>
      <div id={id} className={cx("mt-3 md:block", !open && "hidden")}>{children}</div>
    </div>
  );
}
