import type { ReactNode } from "react";

/**
 * Empty state built from the cube's modules: three outlined volumes, one missing, the gap marked in electric blue.
 * It says what is missing and what action fills it, never a decorative illustration alone.
 */
export function ModularEmptyState({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="k-enter flex flex-col items-center gap-4 px-6 py-12 text-center">
      <svg aria-hidden viewBox="0 0 120 96" className="h-20 w-auto" fill="none">
        <g stroke="var(--color-sand)" strokeWidth="1.25">
          <path d="M20 34 L44 20 L68 34 L44 48 Z" />
          <path d="M20 34 V70 L44 84 V48" />
          <path d="M44 84 L68 70 V34" />
          <path d="M70 52 L94 38 L118 52 L94 66 Z" />
          <path d="M70 52 V70 L94 84 V66 M94 84 L118 70 V52" />
        </g>
        <path d="M70 34 L94 20 L118 34 L94 48 Z" stroke="var(--color-gold)" strokeWidth="1.25" strokeDasharray="3 3" />
      </svg>
      <div className="max-w-md">
        <p className="text-base font-semibold text-navy">{title}</p>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
