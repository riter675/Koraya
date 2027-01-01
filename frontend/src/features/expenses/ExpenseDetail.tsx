"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, Pencil, Send, Wallet, X } from "lucide-react";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ApprovalTimeline } from "@/components/finance/ApprovalTimeline";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { Provenance } from "@/components/finance/Provenance";
import { TransactionReference } from "@/components/finance/TransactionReference";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Panel } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ReasonDialog } from "@/features/reconciliation/ReconciliationPage";
import { useOrganization } from "@/features/organizations/useOrganization";
import { useSession } from "@/features/session/useSession";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { isApiError } from "@/lib/errors/api-error";
import { errorMessage } from "@/lib/errors/messages";
import { formatDate, isoDay } from "@/lib/formatting/dates";
import { formatMoney } from "@/lib/formatting/money";
import { EXPENSE_STATUS, statusOf } from "@/lib/formatting/status";

type Expense = Schemas["ExpenseView"];

export function ExpenseDetail() {
  const { expenseId } = useParams<{ expenseId: string }>();
  const { orgId, permissions } = useOrganization();
  const me = useSession().data?.user?.id;
  const qc = useQueryClient();
  const notify = useToast();
  const q = useQuery({
    queryKey: keys.scoped(orgId, "expenses", "detail", expenseId),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/expenses/{id}", { params: { path: { orgId, id: expenseId } } })),
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [overrun, setOverrun] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  // The status shown when the page opened: a later status (confirmed by the server after an action) is highlighted once.
  const [firstStatus, setFirstStatus] = useState<string>();
  if (firstStatus === undefined && q.data?.status) setFirstStatus(q.data.status);

  const refresh = () => qc.invalidateQueries({ queryKey: keys.scoped(orgId) });
  async function act(name: string, fn: () => Promise<unknown>, success: string) {
    setErr(null); setBusy(name);
    try { await fn(); notify({ kind: "success", text: success }); await refresh(); }
    catch (x) {
      if (isApiError(x) && x.code === "BUDGET_EXCEEDED") setOverrun(errorMessage(x)); // the raw detail is English and lists internal ids
      else setErr(x);
    } finally { setBusy(null); }
  }

  if (q.isPending) return <TableSkeleton />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;
  const x = q.data;
  const s = statusOf(EXPENSE_STATUS, x.status);
  const author = x.createdBy === me;
  const path = { orgId, id: expenseId };
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Dépense" title={x.description ?? "Dépense"}
        description={<span className="inline-flex flex-wrap items-center gap-2"><Badge key={x.status} tone={s.tone} className={firstStatus !== undefined && x.status !== firstStatus ? "k-confirmed" : undefined}>{s.label}</Badge>{x.supplierName ? <span>· {x.supplierName}</span> : null}{author ? <span className="text-muted">· Vous en êtes l&apos;auteur</span> : null}</span>}
        actions={<>
          {x.status === "DRAFT" && author ? <ButtonLink href={`/app/${orgId}/expenses/${expenseId}/edit`} variant="secondary"><Pencil aria-hidden className="size-4" />Modifier</ButtonLink> : null}
          {x.status === "DRAFT" && author ? <Button loading={busy === "submit"} onClick={() => act("submit", () => unwrap(api.POST("/api/v1/organizations/{orgId}/expenses/{id}/submit", { params: { path } })), "Dépense soumise pour approbation.")}><Send aria-hidden className="size-4" />Soumettre</Button> : null}
          {x.status === "SUBMITTED" && permissions.has("EXPENSE_APPROVE") && !author ? <>
            <Button loading={busy === "approve"} onClick={() => act("approve", () => unwrap(api.POST("/api/v1/organizations/{orgId}/expenses/{id}/approve", { params: { path }, body: {} })), "Dépense approuvée.")}><Check aria-hidden className="size-4" />Approuver</Button>
            <Button variant="secondary" onClick={() => setRejectOpen(true)}><X aria-hidden className="size-4" />Rejeter</Button>
          </> : null}
          {x.status === "APPROVED" && permissions.has("EXPENSE_RECORD_PAYMENT") ? <Button onClick={() => setPayOpen(true)}><Wallet aria-hidden className="size-4" />Enregistrer le paiement</Button> : null}
          {(x.status === "DRAFT" || x.status === "SUBMITTED") && (author || permissions.has("EXPENSE_APPROVE")) ? (
            <Button variant="ghost" onClick={() => setCancelOpen(true)}><Ban aria-hidden className="size-4" />Annuler la dépense</Button>
          ) : null}
        </>} />
      {x.status === "SUBMITTED" && author && permissions.has("EXPENSE_APPROVE") ? (
        <p className="mb-4 rounded-sm bg-info-soft px-3 py-2 text-sm text-info">Contrôle à quatre yeux : une autre personne habilitée doit approuver cette dépense.</p>
      ) : null}
      <FormError error={err} />
      <div className="mt-2 grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Panel className="overflow-hidden">
          <div className="bg-hero px-5 py-6 text-on-hero">
            <p className="flex items-center gap-3 text-xs text-hero-muted">Montant <Provenance kind="declared" /></p>
            <p className="k-figure mt-1.5 text-[2.5rem] leading-none">{formatMoney(x.amountMinor ?? 0, x.currency ?? "XOF")}</p>
          </div>
          <dl className="grid p-5 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted">Date de la dépense</dt><dd className="tabular">{formatDate(x.expenseDate)}</dd></div>
            <div><dt className="text-muted">Échéance</dt><dd className="tabular">{formatDate(x.dueDate)}</dd></div>
            <div><dt className="text-muted">Fournisseur</dt><dd>{x.supplierName ?? "Aucun"}</dd></div>
            <div><dt className="text-muted">Catégorie</dt><dd>{x.categoryName ?? "Sans catégorie"}</dd></div>
            <div><dt className="text-muted">Référence de facture</dt><dd><TransactionReference value={x.invoiceReference} /></dd></div>
            {x.status === "PAID" ? <>
              <div><dt className="text-muted">Paiement enregistré le</dt><dd className="tabular">{formatDate(x.paidOn)}</dd></div>
              <div><dt className="text-muted">Référence du paiement</dt><dd><TransactionReference value={x.paymentReference} /></dd></div>
              <div><dt className="text-muted">Justificatif</dt><dd>{x.paymentTransactionId ? <TransactionReference value={x.paymentTransactionId} label="Transaction liée" /> : "Aucune transaction importée liée"}</dd></div>
            </> : null}
          </dl>
        </Panel>
        <Panel className="p-5"><h2 className="k-section mb-4 text-navy">Circuit d&apos;approbation</h2><ApprovalTimeline expense={x} /></Panel>
      </div>

      <ConfirmDialog open={cancelOpen} onClose={() => setCancelOpen(false)} title="Annuler cette dépense ?" confirmLabel="Annuler la dépense" dismissLabel="Garder la dépense" tone="danger"
        onConfirm={async () => { await unwrap(api.POST("/api/v1/organizations/{orgId}/expenses/{id}/cancel", { params: { path } })); notify({ kind: "success", text: "Dépense annulée." }); await refresh(); }}>
        <p className="font-medium text-navy">{x.description} · {formatMoney(x.amountMinor ?? 0, x.currency ?? "XOF")}</p>
        <p>Elle sort du circuit d&apos;approbation et ne pourra pas être rouverte. Elle reste visible dans la liste, avec son historique.</p>
      </ConfirmDialog>
      <ReasonDialog open={rejectOpen} onClose={() => setRejectOpen(false)} title="Rejeter la dépense" confirm="Rejeter" minLength={1} danger hint="Motif communiqué à l'auteur (obligatoire)."
        onSubmit={async (reason) => { await unwrap(api.POST("/api/v1/organizations/{orgId}/expenses/{id}/reject", { params: { path }, body: { reason } })); setRejectOpen(false); notify({ kind: "success", text: "Dépense rejetée." }); await refresh(); }} />
      <ReasonDialog open={overrun !== null} onClose={() => setOverrun(null)} title="Dépassement de budget" confirm="Approuver malgré le dépassement" minLength={1} danger
        hint={`${overrun ?? ""} Justifiez l'approbation : la décision est tracée dans le journal d'audit.`}
        onSubmit={async (reason) => { await unwrap(api.POST("/api/v1/organizations/{orgId}/expenses/{id}/approve", { params: { path }, body: { acknowledgeBudgetOverrun: true, reason } })); setOverrun(null); notify({ kind: "success", text: "Dépense approuvée avec dépassement de budget." }); await refresh(); }} />
      <PaymentDialog open={payOpen} onClose={() => setPayOpen(false)} orgId={orgId} expense={x} onDone={async () => { setPayOpen(false); notify({ kind: "success", text: "Paiement enregistré." }); await refresh(); }} />
    </>
  );
}

/** Records that the expense was paid. Optionally links the imported debit that evidences it (exact amount). */
function PaymentDialog({ open, onClose, orgId, expense, onDone }: { open: boolean; onClose: () => void; orgId: string; expense: Expense; onDone: () => Promise<void> }) {
  const [paidOn, setPaidOn] = useState(isoDay(new Date()));
  const [reference, setReference] = useState("");
  const [transactionId, setTransactionId] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const candidates = useQuery({
    queryKey: keys.scoped(orgId, "transactions", "payment-candidates", expense.id),
    enabled: open,
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/transactions", { params: { path: { orgId }, query: {
      direction: "DEBIT", currency: expense.currency, minAmount: -(expense.amountMinor ?? 0), maxAmount: -(expense.amountMinor ?? 0), size: 50,
    } } })),
  });
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      await unwrap(api.POST("/api/v1/organizations/{orgId}/expenses/{id}/payment", { params: { path: { orgId, id: expense.id! } }, body: { paidOn, paymentReference: reference.trim() || null, transactionId: transactionId || null } }));
      await onDone();
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Enregistrer le paiement"
      description="Indique que cette dépense a été réglée en dehors de KORAYA. Aucun paiement n'est émis par la plateforme."
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button type="submit" form="pay-form" loading={busy}>Enregistrer</Button></>}>
      <form id="pay-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError error={err} />
        <TextField label="Date du paiement" type="date" required max={isoDay(new Date())} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        <TextField label="Référence du paiement" mono maxLength={140} hint="Numéro de virement, de chèque ou de transaction mobile money." value={reference} onChange={(e) => setReference(e.target.value)} />
        <SelectField label="Transaction importée justificative" value={transactionId} onChange={(e) => setTransactionId(e.target.value)}
          hint={`Débits importés de exactement ${formatMoney(expense.amountMinor ?? 0, expense.currency ?? "XOF")}.`}>
          <option value="">Aucune (à rapprocher plus tard)</option>
          {candidates.data?.items?.map((t) => <option key={t.id} value={t.id}>{formatDate(t.bookingDate)} · {t.description?.slice(0, 50)} · {t.accountName}</option>)}
        </SelectField>
        {candidates.isError ? <p role="alert" className="text-xs text-danger">Les débits importés n&apos;ont pas pu être chargés. <button type="button" className="k-hit font-medium underline" onClick={() => void candidates.refetch()}>Réessayer</button> Vous pouvez aussi enregistrer sans justificatif.</p> : null}
        {candidates.data && (candidates.data.items ?? []).length === 0 ? <p className="text-xs text-muted">Aucun débit importé de ce montant pour l&apos;instant.</p> : null}
      </form>
    </Dialog>
  );
}

