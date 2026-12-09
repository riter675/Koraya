import type { ReactNode } from "react";

interface Props {
  /** Short index shown in mono ("02", "IMP"), echoing architectural drawing references. */
  index?: string;
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  as?: "h1" | "h2";
}

/**
 * Page and section header of the "Architectural Finance" style: an index in mono, a heading set in Manrope,
 * a hairline that runs the full width and turns at the cube's 30° angle under the index.
 */
export function ArchitecturalSectionHeader({ index, eyebrow, title, description, actions, as: H = "h1" }: Props) {
  return (
    <header className="mb-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {(index || eyebrow) && (
            <p className="mb-2 flex items-center gap-2 text-xs font-medium tracking-[0.14em] text-muted uppercase">
              {index ? <span className="font-mono text-electric-ink">{index}</span> : null}
              {index && eyebrow ? <span aria-hidden className="h-px w-4 bg-silver" /> : null}
              {eyebrow}
            </p>
          )}
          <H className={H === "h1" ? "text-2xl font-bold text-navy md:text-[1.75rem]" : "text-lg font-semibold text-navy"}>{title}</H>
          {description ? <p className="mt-1.5 max-w-3xl text-sm text-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <div aria-hidden className="k-signature mt-4" />
    </header>
  );
}
