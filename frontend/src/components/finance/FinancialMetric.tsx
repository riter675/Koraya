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
  /** On a dark hero block: light inks; the sign alone tells a negative amount. */
  onHero?: boolean;
  /** On phones: label and figure on one line, so a summary does not push the list it introduces off the screen. */
  compact?: boolean;
}

/**
 * A single figure with its label and its nature. Money is always shown with its currency; one metric never
 * aggregates several currencies (callers render one metric per currency).
 */
export function FinancialMetric({ label, amountMinor, currency, value, nature, signed, emphasis, footer, onHero, compact }: Props) {
  const shown = amountMinor != null && currency ? formatMoney(amountMinor, currency, { signed }) : value ?? "Non disponible";
  const negative = amountMinor != null && BigInt(amountMinor) < 0n;
  return (
    <div className={cx("flex gap-1.5", compact ? "max-sm:items-baseline max-sm:justify-between max-sm:gap-3 sm:flex-col" : "flex-col")}>
      <p className={cx("text-xs", onHero ? "text-hero-muted" : "text-muted")}>{label}</p>
      <p className={cx("k-figure leading-tight break-words", compact ? (emphasis ? "max-sm:text-xl sm:text-[1.875rem]" : "max-sm:text-lg sm:text-[1.5rem]") : emphasis ? "text-[1.875rem]" : "text-[1.5rem]", onHero ? "text-on-hero" : negative ? "text-danger" : "text-navy")}>{shown}</p>
      {nature ? <p className={cx("text-xs", onHero ? "text-hero-muted" : "text-muted")}>{nature}</p> : null}
      {footer}
    </div>
  );
}
