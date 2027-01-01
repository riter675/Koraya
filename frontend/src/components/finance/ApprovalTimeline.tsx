import { CheckCircle2, CircleDot, FilePlus2, Send, Wallet, XCircle, Ban } from "lucide-react";
import { formatDate, formatDateTime } from "@/lib/formatting/dates";
import { cx } from "@/lib/cx";

interface Expense {
  status?: string;
  createdAt?: string;
  submittedAt?: string | null;
  decidedAt?: string | null;
  decisionReason?: string | null;
  budgetOverride?: boolean;
  paidOn?: string | null;
  paymentReference?: string | null;
}

interface Step { key: string; label: string; at?: string | null; detail?: string | null; state: "done" | "current" | "todo" | "stopped"; Icon: typeof CheckCircle2 }

/**
 * Lifecycle of an expense, from the timestamps the backend records. "Paiement enregistré" means the payment was
 * recorded in KORAYA (optionally evidenced by an imported transaction); KORAYA does not execute payments.
 */
export function ApprovalTimeline({ expense, people }: { expense: Expense; people?: { decidedBy?: string | null } }) {
  const st = expense.status ?? "DRAFT";
  const rejected = st === "REJECTED";
  const cancelled = st === "CANCELLED";
  const steps: Step[] = [
    { key: "created", label: "Créée", at: expense.createdAt, state: "done", Icon: FilePlus2 },
    { key: "submitted", label: "Soumise pour approbation", at: expense.submittedAt, state: expense.submittedAt ? "done" : st === "DRAFT" ? "current" : "todo", Icon: Send },
    rejected
      ? { key: "decided", label: "Rejetée", at: expense.decidedAt, detail: expense.decisionReason, state: "stopped", Icon: XCircle }
      : {
          key: "decided", label: "Approuvée", at: expense.decidedAt,
          detail: expense.budgetOverride ? `Dépassement de budget accepté${expense.decisionReason ? ` : ${expense.decisionReason}` : ""}` : expense.decisionReason,
          state: expense.decidedAt ? "done" : st === "SUBMITTED" ? "current" : "todo", Icon: CheckCircle2,
        },
    { key: "paid", label: "Paiement enregistré", at: expense.paidOn, detail: expense.paymentReference ? `Réf. ${expense.paymentReference}` : null,
      state: st === "PAID" ? "done" : st === "APPROVED" ? "current" : "todo", Icon: Wallet },
  ];
  const shown = rejected ? steps.slice(0, 3) : steps;
  if (cancelled) shown.push({ key: "cancelled", label: "Annulée", state: "stopped", Icon: Ban });
  return (
    <ol className="relative flex flex-col gap-0">
      {shown.map((s, i) => (
        <li key={s.key} className="relative flex gap-3 pb-5 last:pb-0">
          {i < shown.length - 1 ? <span aria-hidden className={cx("absolute top-6 left-[11px] h-[calc(100%-1.25rem)] w-px", s.state === "done" ? "bg-strong" : "bg-line")} /> : null}
          <span className={cx("relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border bg-surface",
            s.state === "done" && "border-navy text-navy", s.state === "current" && "border-forest text-link",
            s.state === "todo" && "border-line text-muted", s.state === "stopped" && "border-danger text-danger")}>
            {s.state === "current" ? <CircleDot aria-hidden className="size-3.5" /> : <s.Icon aria-hidden className="size-3.5" />}
          </span>
          <div className="min-w-0 pt-0.5">
            <p className={cx("text-sm font-medium", s.state === "todo" ? "text-muted" : "text-ink")}>
              {s.label}
              <span className="sr-only">{s.state === "done" ? " (fait)" : s.state === "current" ? " (étape en cours)" : s.state === "stopped" ? "" : " (à venir)"}</span>
            </p>
            {s.at ? <p className="text-xs text-muted tabular">{s.key === "paid" ? formatDate(s.at) : formatDateTime(s.at)}</p> : null}
            {s.detail ? <p className="mt-0.5 text-xs text-ink">{s.detail}</p> : null}
            {s.key === "decided" && people?.decidedBy && s.at ? <p className="text-xs text-muted">par {people.decidedBy}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
