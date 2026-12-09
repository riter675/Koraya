import type { ReactNode } from "react";
import { formatMoney, type Minor } from "@/lib/formatting/money";
import { cx } from "@/lib/cx";

interface Props {
  label: string;
  amountMinor?: Minor | null;
  currency?: string;
  /** For counts and non-money values. */
  value?: ReactNode;
  /** Short statement of what the number is (and is not): "Flux importés, pas un solde vérifié". */
  nature?: string;
  signed?: boolean;
  emphasis?: boolean;
  footer?: ReactNode;
}

/**
 * A single figure with its label and its nature. Money is always shown with its currency; one metric never
 * aggregates several currencies (callers render one metric per currency).
 */
export function FinancialMetric({ label, amountMinor, currency, value, nature, signed, emphasis, footer }: Props) {
  const shown = amountMinor != null && currency ? formatMoney(amountMinor, currency, { signed }) : value ?? "—";
  const negative = amountMinor != null && BigInt(amountMinor) < 0n;
  return (
    <div className={cx("relative flex flex-col gap-1 border-l-2 py-1 pl-4", emphasis ? "border-electric" : "border-silver")}>
      <p className="text-xs font-medium tracking-wide text-muted uppercase">{label}</p>
      <p className={cx("font-display text-2xl font-bold tabular", negative ? "text-danger" : "text-navy")}>{shown}</p>
      {nature ? <p className="text-xs text-muted">{nature}</p> : null}
      {footer}
    </div>
  );
}
