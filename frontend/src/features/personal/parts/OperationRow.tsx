import { ArrowLeftRight } from "lucide-react";
import type { Operation, Transfer } from "../data";
import { formatPersonalMoney } from "../money";
import { operationCaption, rowStatus, transferCounterpart } from "../present";

/**
 * One operation as the backend returned it: signed amount, category, origin and status. A transfer leg is named by its
 * other side and carries the backend's fee; it is neither income nor expense. Cancelled and excluded rows stay visible,
 * marked, with their amount struck through (they count nowhere).
 */
export function OperationRow({ op, transfer, withAccount }: { op: Operation; transfer?: Transfer; withAccount: boolean }) {
  const status = rowStatus(op);
  const currency = op.currency ?? "XOF";
  const isTransfer = Boolean(op.transferId);
  const title = isTransfer ? transferCounterpart(op, transfer) : op.description ?? "Opération";
  const fee = transfer?.feeMinor ? ` · ${formatPersonalMoney(transfer.feeMinor, currency)} de frais` : "";
  const caption = isTransfer
    ? `Virement · ni entrée ni sortie${fee}${status === "cancelled" ? " · annulé" : ""}`
    : operationCaption(op, { withAccount });
  const amount = formatPersonalMoney(op.amountMinor ?? 0, currency, { signed: true });
  return (
    <li className="ps-op" data-status={status ?? undefined}>
      <span className="ps-op-badge" aria-hidden>
        {isTransfer ? <ArrowLeftRight size={18} /> : (op.description ?? "?").trim().charAt(0).toUpperCase()}
      </span>
      <span className="ps-op-text">
        <span className="ps-op-title">{title}</span>
        <span className="ps-caption ps-muted">{caption}</span>
      </span>
      <span className={`ps-op-amount ${(op.amountMinor ?? 0) > 0 && !status ? "ps-income" : ""}`}>
        {status ? <s>{amount}</s> : amount}
        {status ? <span className="sr-only"> (ne compte pas)</span> : null}
      </span>
    </li>
  );
}
