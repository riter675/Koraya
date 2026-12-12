import { formatMoney } from "@/lib/formatting/money";
import { cx } from "@/lib/cx";

/** Signed amount: credits show "+", debits "−"; the sign is in the text, colour only reinforces it. */
export function Amount({ amountMinor, currency, className }: { amountMinor?: number | null; currency?: string | null; className?: string }) {
  if (amountMinor == null || !currency) return <span className="text-muted">Non renseigné</span>;
  return (
    <span className={cx("font-medium tabular whitespace-nowrap", amountMinor < 0 ? "text-ink" : "text-success", className)}>
      {formatMoney(amountMinor, currency, { signed: true })}
    </span>
  );
}
