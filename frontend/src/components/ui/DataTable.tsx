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
export function DataTable<T>({ rows, columns, caption, rowKey, onRowClick, rowAction }: {
  rows: T[]; columns: Column<T>[]; caption: string; rowKey: (r: T) => string;
  onRowClick?: (r: T) => void;
  /** Read before the cell text, so the spoken name always contains what is shown (WCAG 2.5.3). */
  rowAction?: string;
}) {
  return (
    <div className="relative overflow-x-auto rounded-t-lg">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-line bg-ivory text-xs text-muted">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cx("px-3 py-3 font-medium md:px-4 whitespace-nowrap", c.align === "right" ? "text-right" : "text-left", c.secondary && "max-md:hidden", c.className)}>{c.header}</th>
            ))}
          </tr>
        </thead>
        <tbody className="k-handoff divide-y divide-line">
          {rows.map((r) => (
            <tr key={rowKey(r)} className={cx(onRowClick && "cursor-pointer transition-colors hover:bg-ivory/60")} onClick={onRowClick ? () => onRowClick(r) : undefined}>
              {columns.map((c, i) => (
                <td key={c.key} className={cx("px-3 py-3.5 align-top md:px-4", c.align === "right" && "text-right tabular whitespace-nowrap", c.secondary && "max-md:hidden", c.className)}>
                  {i === 0 && onRowClick ? (
                    <button type="button" className="max-w-full text-left hover:underline focus-visible:underline" onClick={(e) => { e.stopPropagation(); onRowClick(r); }}>
                      {rowAction ? <span className="sr-only">{rowAction} </span> : null}{c.cell(r)}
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
  return <div className={cx("k-panel", className)}>{children}</div>;
}
