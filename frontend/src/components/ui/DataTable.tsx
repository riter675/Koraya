import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: "left" | "right";
  className?: string;
  /** Hidden below the md breakpoint (secondary information). */
  secondary?: boolean;
}

/** Accessible table: caption, scoped headers, right-aligned tabular amounts, optional row action. */
export function DataTable<T>({ rows, columns, caption, rowKey, onRowClick, rowLabel }: {
  rows: T[]; columns: Column<T>[]; caption: string; rowKey: (r: T) => string;
  onRowClick?: (r: T) => void; rowLabel?: (r: T) => string;
}) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-ink/70 text-2xs font-semibold tracking-[0.1em] text-muted uppercase">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cx("px-4 pt-4 pb-2.5 font-semibold whitespace-nowrap", c.align === "right" ? "text-right" : "text-left", c.secondary && "max-md:hidden", c.className)}>{c.header}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={rowKey(r)} className={cx(onRowClick && "cursor-pointer transition-colors hover:bg-canvas")} onClick={onRowClick ? () => onRowClick(r) : undefined}>
              {columns.map((c, i) => (
                <td key={c.key} className={cx("px-4 py-3 align-top", c.align === "right" && "text-right tabular whitespace-nowrap", c.secondary && "max-md:hidden", c.className)}>
                  {i === 0 && onRowClick ? (
                    <button type="button" className="text-left hover:underline focus-visible:underline" onClick={(e) => { e.stopPropagation(); onRowClick(r); }} aria-label={rowLabel?.(r)}>
                      {c.cell(r)}
                    </button>
                  ) : c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-lg border border-line bg-surface", className)}>{children}</div>;
}
