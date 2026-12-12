import type { ReactNode } from "react";

interface Props {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  as?: "h1" | "h2";
}

/**
 * Page and section header: a short eyebrow naming the area, the title, an optional description and the page's
 * actions, closed by the KORAYA signature hairline.
 */
export function ArchitecturalSectionHeader({ eyebrow, title, description, actions, as: H = "h1" }: Props) {
  return (
    <header className="mb-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {eyebrow ? <p className="k-eyebrow mb-2.5 text-muted">{eyebrow}</p> : null}
          <H className={H === "h1" ? "text-[1.75rem] leading-tight font-semibold text-navy md:text-[2rem]" : "text-lg font-semibold text-navy"}>{title}</H>
          {description ? <p className="mt-1.5 max-w-3xl text-sm text-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <div aria-hidden className="k-signature mt-4" />
    </header>
  );
}
