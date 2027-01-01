import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/**
 * A count or a dot set slightly off the corner of an icon. It is drawn only for something real and waiting; the number is
 * hidden from assistive technology, so the control's own text must say it (« Rappels, 3 non lus »).
 */
export function CountBadge({ count, dot = false, children, className }: { count: number; dot?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cx("k-badged", className)}>
      {children}
      {count > 0 ? <span aria-hidden className="k-count" data-dot={dot || undefined}>{dot ? null : count > 99 ? "99+" : count}</span> : null}
    </span>
  );
}
