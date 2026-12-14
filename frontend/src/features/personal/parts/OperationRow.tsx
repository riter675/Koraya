import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";
import type { Operation, TransferDetail } from "../data";
import { direction, formatPersonalMoney } from "../money";
import { operationCaption, rowStatus, transferCounterpart } from "../present";

/**
 * One operation as the backend returned it: signed amount, category, origin and status. A transfer leg is named by its
 * other side and carries the backend's fee; it is neither income nor expense. Cancelled and excluded rows stay visible,
 * marked, with their amount struck through (they count nowhere). While a transfer's details are loading, or when they
 * could not be loaded, the row says so: it never shows a leg without its other side as if that were all there is.
 * Every row opens the operation's page (P3.4), where it can be corrected, edited, excluded or unlinked.
 */
export function OperationRow({ op, transfer: detail, withAccount }: { op: Operation; transfer?: TransferDetail; withAccount: boolean }) {
  const status = rowStatus(op);
  const currency = op.currency ?? "XOF";
  const isTransfer = Boolean(op.transferId);
  const transfer = detail?.status === "ready" ? detail.transfer : undefined;
  const title = isTransfer ? transferCounterpart(op, transfer) : op.description ?? "Opération";
  const fee = transfer?.feeMinor ? ` · ${formatPersonalMoney(transfer.feeMinor, currency)} de frais` : "";
  const caption = !isTransfer
    ? operationCaption(op, { withAccount })
    : detail?.status === "failed"
      ? `Virement · détails indisponibles (autre compte, frais)${status === "cancelled" ? " · annulé" : ""}`
      : detail?.status !== "ready"
        ? "Virement · chargement des détails…"
        : `Virement · ni entrée ni sortie${fee}${status === "cancelled" ? " · annulé" : ""}`;
  const amount = formatPersonalMoney(op.amountMinor ?? 0, currency, { signed: true });
  return (
    <li className="ps-op" data-status={status ?? undefined} data-transfer={isTransfer ? detail?.status ?? "loading" : undefined}>
      <Link href={`/app/personnel/operations/${op.id}`} className="ps-op-link">
      <span className="ps-op-badge" aria-hidden>
        {isTransfer ? <ArrowLeftRight size={18} /> : (op.description ?? "?").trim().charAt(0).toUpperCase()}
      </span>
      <span className="ps-op-text">
        <span className="ps-op-title">{title}</span>
        <span className="ps-caption ps-muted">{caption}</span>
      </span>
      <span className={`ps-op-amount ${direction(op.amountMinor ?? 0) === "in" && !status ? "ps-income" : ""}`}>
        {status ? <s>{amount}</s> : amount}
        {status ? <span className="sr-only"> (ne compte pas)</span> : null}
      </span>
      </Link>
    </li>
  );
}
