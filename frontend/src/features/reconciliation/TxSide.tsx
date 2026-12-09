import { Amount } from "@/components/finance/Amount";
import { Skeleton } from "@/components/ui/Skeleton";
import type { Schemas } from "@/lib/api/client";
import { formatDate } from "@/lib/formatting/dates";

/** One side of a match: statement line or book entry. */
export function TxSide({ label, tx }: { label: string; tx?: Schemas["TransactionView"] }) {
  return (
    <div className="min-w-0">
      <p className="text-[0.68rem] font-semibold tracking-[0.12em] text-muted uppercase">{label}</p>
      {tx ? (
        <>
          <p className="truncate text-sm font-medium text-navy" title={tx.description}>{tx.description}</p>
          <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted">
            <span className="tabular">{formatDate(tx.bookingDate)}</span>
            <span>{tx.accountName}</span>
            {tx.externalRef ? <span className="font-mono">{tx.externalRef}</span> : null}
          </p>
          <p className="mt-0.5"><Amount amountMinor={tx.amountMinor} currency={tx.currency} /></p>
        </>
      ) : <div className="mt-1 flex flex-col gap-1.5"><Skeleton className="h-4 w-48" /><Skeleton className="h-3 w-32" /></div>}
    </div>
  );
}
