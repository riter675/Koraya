import { cx } from "@/lib/cx";

export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cx("block animate-pulse rounded-xs bg-line/70", className)} />;
}

/** Loading state for tables: keeps the layout stable and announces loading once. */
export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3 py-4">
      <span className="sr-only">Chargement…</span>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="grid gap-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }, (_, c) => <Skeleton key={c} className="h-4" />)}
        </div>
      ))}
    </div>
  );
}
