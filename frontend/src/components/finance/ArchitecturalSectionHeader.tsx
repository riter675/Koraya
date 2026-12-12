import type { ReactNode } from "react";

interface Props {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  as?: "h1" | "h2";
}

/**
 * Page and section header: a short eyebrow naming the area, the title in the serif, an optional description and
 * the page's actions, closed by a ruled line like the head of a ledger page (ink for a page, a hairline for a section).
 */
export function ArchitecturalSectionHeader({ eyebrow, title, description, actions, as: H = "h1" }: Props) {
  return (
    <header className={H === "h1" ? "mb-8 border-b border-ink/85 pb-5" : "mb-5 border-b border-line pb-3"}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          {eyebrow ? <p className="k-eyebrow mb-2 text-muted">{eyebrow}</p> : null}
          <H className={H === "h1" ? "text-[2rem] leading-[1.08] text-navy md:text-[2.5rem]" : "text-lg font-semibold text-navy"}>{title}</H>
          {description ? <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
