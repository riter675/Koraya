"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Play, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { FinancialPeriodSelector } from "@/components/finance/FinancialPeriodSelector";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { ReconciliationStatus } from "@/components/finance/ReconciliationStatus";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { HoldButton } from "@/components/ui/HoldButton";
import { Panel } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextAreaField } from "@/components/ui/Field";
import { Pagination } from "@/components/ui/Pagination";
import { Tabs } from "@/components/ui/Tabs";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useAccounts } from "@/features/financial-data/queries";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { errorMessage } from "@/lib/errors/messages";
import { isApiError } from "@/lib/errors/api-error";
import { formatDateTime, presetPeriod, type Period } from "@/lib/formatting/dates";
import { formatMoney } from "@/lib/formatting/money";
import { EXCEPTION_TYPE } from "@/lib/formatting/status";
import { cx } from "@/lib/cx";
import { useUrlState } from "@/lib/useUrlState";
import { ManualMatch } from "./ManualMatch";
import { TxSide } from "./TxSide";
import { useTransactionsById } from "./useTransactionsById";

const TABS = [
  { key: "proposed", label: "À valider" },
  { key: "exceptions", label: "Exceptions" },
  { key: "confirmed", label: "Confirmés" },
  { key: "manual", label: "Rapprochement manuel" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export function ReconciliationPage() {
  const { orgId, permissions } = useOrganization();
  const { state, set } = useUrlState(["tab"] as const);
  const tab = (TABS.some((t) => t.key === state.tab) ? state.tab : "proposed") as Tab;
  // Same keys as the overview's « À traiter », so both pages show one answer.
  const proposals = useQuery({
    queryKey: keys.scoped(orgId, "reconciliation", "matches", "PROPOSED", "count"), select: (r) => r.totalItems ?? 0,
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/reconciliation/matches", { params: { path: { orgId }, query: { status: "PROPOSED", size: 1 } } })),
  });
  const exceptions = useQuery({
    queryKey: keys.scoped(orgId, "reconciliation", "exceptions", "OPEN", "count"), select: (r) => r.totalItems ?? 0,
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/reconciliation/exceptions", { params: { path: { orgId }, query: { status: "OPEN", size: 1 } } })),
  });
  const counts: Partial<Record<Tab, number>> = { proposed: proposals.data, exceptions: exceptions.data };
  const visible = TABS.filter((t) => t.key !== "manual" || permissions.has("RECONCILIATION_MATCH")).map((t) => ({ ...t, count: counts[t.key] }));
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Contrôle" title="Rapprochement"
        description="Comparez les lignes de relevé (banque, mobile money) aux écritures de vos livres. Le moteur propose ; une personne habilitée valide. Chaque décision est tracée." />
      {permissions.has("RECONCILIATION_MATCH") ? <RunPanel orgId={orgId} waiting={proposals.isPending ? null : (proposals.data ?? 0)} onReview={() => set({ tab: "proposed" })} /> : null}
      <div className="mt-8"><Tabs tabs={visible} value={tab} onChange={(k) => set({ tab: k })} label="Vues du rapprochement" idPrefix="rec" /></div>
      <div role="tabpanel" id="rec-panel" aria-labelledby={`rec-tab-${tab}`}>
        {tab === "proposed" ? <Matches orgId={orgId} status="PROPOSED" /> : null}
        {tab === "confirmed" ? <Matches orgId={orgId} status="CONFIRMED" /> : null}
        {tab === "exceptions" ? <Exceptions orgId={orgId} /> : null}
        {tab === "manual" ? <ManualMatch orgId={orgId} /> : null}
      </div>
    </>
  );
}

/**
 * Automatic run. When proposals already wait for a decision, the form folds into one line so they come first; with
 * nothing to decide, it is open, because running is then the next step. `waiting` is null until the count is known.
 */
function RunPanel({ orgId, waiting, onReview }: { orgId: string; waiting: number | null; onReview: () => void }) {
  const formId = useId();
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? waiting === 0;
  const accounts = useAccounts(orgId);
  const qc = useQueryClient();
  const [statement, setStatement] = useState("");
  const [book, setBook] = useState("");
  const [period, setPeriod] = useState<Period>(presetPeriod("month"));
  const run = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/organizations/{orgId}/reconciliation/automatic", { params: { path: { orgId } }, body: { statementAccountId: statement, bookAccountId: book, from: period.from, to: period.to } })),
    onSuccess: () => { setChoice(false); return qc.invalidateQueries({ queryKey: keys.scoped(orgId) }); },
  });
  const stmt = accounts.data?.find((a) => a.id === statement);
  const bk = accounts.data?.find((a) => a.id === book);
  const mismatch = stmt && bk && stmt.currency !== bk.currency;
  const stats = run.data?.stats as Record<string, number> | undefined;
  // The form folds after a run: focus goes to its result, not to nowhere.
  const result = useRef<HTMLDivElement>(null);
  const runId = run.data?.createdAt;
  useEffect(() => { if (runId) result.current?.focus(); }, [runId]);
  return (
    <Panel className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="k-eyebrow text-link">Rapprochement automatique</h2>
          {open ? null : <p className="mt-1 text-sm text-muted">Compare un relevé à vos livres et propose les correspondances.</p>}
        </div>
        <Button variant="secondary" size="sm" aria-expanded={open} aria-controls={formId} onClick={() => setChoice(!open)}>
          {open ? "Replier" : "Préparer un rapprochement"}<ChevronDown aria-hidden className={cx("size-4 transition-transform duration-[var(--duration-micro)]", open && "rotate-180")} />
        </Button>
      </div>
      <form id={formId} hidden={!open} className={cx("mt-4 flex-col gap-4", open ? "flex" : "hidden")} onSubmit={(e: FormEvent) => { e.preventDefault(); run.mutate(); }}>
        <div className="grid gap-4 md:grid-cols-2">
          <SelectField label="Relevé (côté banque / opérateur)" required value={statement} onChange={(e) => setStatement(e.target.value)}>
            <option value="">Choisir un compte…</option>
            {accounts.data?.filter((a) => a.sourceType !== "INTERNAL_BOOKS").map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </SelectField>
          <SelectField label="Livres (côté comptabilité)" required value={book} onChange={(e) => setBook(e.target.value)}
            error={mismatch ? "Les deux comptes doivent avoir la même devise." : undefined}>
            <option value="">Choisir un compte…</option>
            {accounts.data?.filter((a) => a.id !== statement).map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </SelectField>
        </div>
        <FinancialPeriodSelector value={period} onChange={setPeriod} />
        <FormError error={run.error} />
        {accounts.data && accounts.data.length < 2 ? <p className="text-sm text-muted">Il faut deux comptes de même devise : celui du relevé et celui de vos livres. <Link className="text-link underline" href={`/app/${orgId}/sources`}>Ajouter un compte</Link></p> : null}
        <div><Button type="submit" loading={run.isPending} disabled={!statement || !book || Boolean(mismatch) || period.from > period.to}><Play aria-hidden className="size-4" />Lancer le rapprochement</Button></div>
      </form>
      {stats ? (
        <div ref={result} tabIndex={-1} role="status" className="mt-5 outline-none grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
          {[["statementItems", "Lignes de relevé"], ["bookItems", "Écritures"], ["autoConfirmed", "Confirmés automatiquement"], ["proposed", "Propositions"], ["exceptionsDetected", "Exceptions détectées"], ["newExceptions", "Nouvelles exceptions"]].map(([k, l]) => (
            <div key={k}><p className="text-xs text-muted">{l}</p><p className="text-xl font-bold tracking-tight text-navy tabular">{(stats[k!] ?? 0).toLocaleString("fr-FR")}</p></div>
          ))}
          <p className="col-span-2 text-xs text-muted sm:col-span-3 lg:col-span-6">Exécuté le {formatDateTime(run.data?.createdAt)}. Seules les correspondances exactes sont confirmées automatiquement ; les autres attendent une validation.</p>
          {(stats.proposed ?? 0) > 0 ? <div className="sm:col-span-3 lg:col-span-6"><Button size="sm" variant="secondary" onClick={onReview}>Examiner les propositions</Button></div> : null}
        </div>
      ) : null}
    </Panel>
  );
}

function Matches({ orgId, status }: { orgId: string; status: "PROPOSED" | "CONFIRMED" }) {
  const { permissions } = useOrganization();
  const qc = useQueryClient();
  const notify = useToast();
  const [page, setPage] = useState(0);
  const [rejecting, setRejecting] = useState<Schemas["MatchView"] | null>(null);
  const [reversing, setReversing] = useState<Schemas["MatchView"] | null>(null);
  const q = useQuery({
    queryKey: keys.scoped(orgId, "reconciliation", "matches", status, page),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/reconciliation/matches", { params: { path: { orgId }, query: { status, page, size: 20 } } })),
    placeholderData: (p) => p,
  });
  const items = q.data?.items ?? [];
  const tx = useTransactionsById(orgId, items.flatMap((m) => [m.statementTransactionId, m.bookTransactionId]));
  const done = (text: string) => { notify({ kind: "success", text }); void qc.invalidateQueries({ queryKey: keys.scoped(orgId) }); };
  const fail = (e: unknown) => notify({ kind: "error", text: errorMessage(e), traceId: isApiError(e) ? e.traceId : undefined });
  const approve = useMutation({
    mutationFn: (m: Schemas["MatchView"]) => unwrap(api.POST("/api/v1/organizations/{orgId}/reconciliation/matches/{id}/approve", { params: { path: { orgId, id: m.id! } }, body: { version: m.version } })),
    onSuccess: () => done("Rapprochement confirmé."), onError: fail,
  });

  if (q.isPending) return <TableSkeleton />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;
  if (items.length === 0) {
    return <Panel><ModularEmptyState title={status === "PROPOSED" ? "Aucune proposition à valider" : "Aucun rapprochement confirmé"}
      description={status === "PROPOSED" ? "Lancez un rapprochement automatique ou créez un rapprochement manuel." : "Les rapprochements validés apparaîtront ici."} /></Panel>;
  }
  return (
    <Panel>
      <ul className="divide-y divide-line">
        {items.map((m) => {
          const s = tx.map.get(m.statementTransactionId!);
          const b = tx.map.get(m.bookTransactionId!);
          const diff = m.amountDifferenceMinor ?? 0;
          return (
            <li key={m.id} className="grid gap-4 px-5 py-4 lg:grid-cols-[1fr_1fr_12rem_auto] lg:items-center">
              <TxSide label="Relevé" tx={s} failed={tx.failed.has(m.statementTransactionId!)} onRetry={tx.retry} />
              <TxSide label="Livres" tx={b} failed={tx.failed.has(m.bookTransactionId!)} onRetry={tx.retry} />
              <div className="flex flex-col gap-1 text-xs">
                <ReconciliationStatus status={m.status!} level={m.level} confidence={m.confidence} />
                {diff !== 0 && s?.currency ? <span className="text-warning">Écart {formatMoney(Math.abs(diff), s.currency)}</span> : <span className="text-muted">Montants identiques</span>}
                {(m.dateDifferenceDays ?? 0) !== 0 ? <span className="text-muted">Écart de {m.dateDifferenceDays} j</span> : null}
                {m.note ? <span className="text-muted">« {m.note} »</span> : null}
                {status === "CONFIRMED" && m.decidedAt ? <span className="text-muted">Confirmé le {formatDateTime(m.decidedAt)}</span> : null}
              </div>
              <div className="flex flex-wrap items-start gap-2 lg:justify-end">
                {status === "PROPOSED" && permissions.has("RECONCILIATION_APPROVE") ? (
                  <>
                    <HoldButton size="sm" disabled={!s || !b} loading={approve.isPending && approve.variables?.id === m.id} onConfirm={() => approve.mutate(m)}
                      dialog={{ title: "Confirmer ce rapprochement ?", confirmLabel: "Confirmer le rapprochement", body: <p>{s?.description ?? "La ligne de relevé"} et {b?.description ?? "l'écriture"} seront rapprochées.{diff !== 0 && s?.currency ? ` Écart : ${formatMoney(Math.abs(diff), s.currency)}.` : ""} La décision est inscrite au journal d&apos;audit.</p> }}>
                      <Check aria-hidden className="size-4" />Maintenir pour confirmer
                    </HoldButton>
                    <Button size="sm" variant="secondary" onClick={() => setRejecting(m)}><X aria-hidden className="size-4" />Rejeter</Button>
                  </>
                ) : null}
                {status === "CONFIRMED" && permissions.has("RECONCILIATION_REVERSE") ? (
                  <Button size="sm" variant="secondary" onClick={() => setReversing(m)}><Undo2 aria-hidden className="size-4" />Annuler</Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <Pagination page={q.data.page ?? 0} totalPages={q.data.totalPages ?? 0} totalItems={q.data.totalItems ?? 0} size={q.data.size ?? 20} onPage={setPage} />
      <ReasonDialog open={rejecting !== null} onClose={() => setRejecting(null)} title="Rejeter la proposition" confirm="Rejeter" minLength={0}
        hint="Facultatif. Les deux transactions redeviennent disponibles pour un autre rapprochement."
        onSubmit={async (reason) => { await unwrap(api.POST("/api/v1/organizations/{orgId}/reconciliation/matches/{id}/reject", { params: { path: { orgId, id: rejecting!.id! } }, body: { reason: reason || null } })); setRejecting(null); done("Proposition rejetée."); }} />
      <ReasonDialog open={reversing !== null} onClose={() => setReversing(null)} title="Annuler un rapprochement confirmé" confirm="Annuler le rapprochement" minLength={10} danger
        hint="Justification obligatoire (10 caractères minimum). L'annulation est tracée dans le journal d'audit."
        onSubmit={async (reason) => { await unwrap(api.POST("/api/v1/organizations/{orgId}/reconciliation/matches/{id}/reverse", { params: { path: { orgId, id: reversing!.id! } }, body: { reason } })); setReversing(null); done("Rapprochement annulé."); }} />
    </Panel>
  );
}

function Exceptions({ orgId }: { orgId: string }) {
  const { permissions } = useOrganization();
  const qc = useQueryClient();
  const notify = useToast();
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState("OPEN");
  const [type, setType] = useState("");
  const [resolving, setResolving] = useState<Schemas["ExceptionView"] | null>(null);
  const q = useQuery({
    queryKey: keys.scoped(orgId, "reconciliation", "exceptions", status, type, page),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/reconciliation/exceptions", { params: { path: { orgId }, query: { status: status || undefined, type: type || undefined, page, size: 20 } } })),
    placeholderData: (p) => p,
  });
  const items = q.data?.items ?? [];
  const tx = useTransactionsById(orgId, items.map((x) => x.transactionId));
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-3">
        <SelectField label="Statut" className="w-48" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
          <option value="OPEN">Ouvertes</option><option value="RESOLVED">Résolues</option><option value="">Toutes</option>
        </SelectField>
        <SelectField label="Type" className="w-64" value={type} onChange={(e) => { setType(e.target.value); setPage(0); }}>
          <option value="">Tous les types</option>
          {Object.entries(EXCEPTION_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </SelectField>
      </div>
      {q.isPending ? <TableSkeleton /> : q.isError ? <ErrorPanel error={q.error} onRetry={() => void q.refetch()} /> : items.length === 0 ? (
        <Panel><ModularEmptyState title="Aucune exception" description="Les écarts détectés lors des rapprochements apparaîtront ici." /></Panel>
      ) : (
        <Panel>
          <ul className="divide-y divide-line">
            {items.map((x) => (
              <li key={x.id} className="grid gap-4 px-5 py-4 lg:grid-cols-[14rem_1fr_auto] lg:items-center">
                <div className="flex flex-col gap-1">
                  <Badge tone={x.status === "OPEN" ? "warning" : "success"}>{EXCEPTION_TYPE[x.type ?? ""] ?? x.type}</Badge>
                  <span className="text-xs text-muted tabular">Détectée le {formatDateTime(x.createdAt)}</span>
                  {x.status === "RESOLVED" ? <span className="text-xs text-muted">Résolue : {x.resolutionNote}</span> : null}
                </div>
                <TxSide label="Transaction" tx={tx.map.get(x.transactionId!)} failed={tx.failed.has(x.transactionId!)} onRetry={tx.retry} />
                <div>{x.status === "OPEN" && permissions.has("RECONCILIATION_MATCH") ? <Button size="sm" variant="secondary" onClick={() => setResolving(x)}>Résoudre</Button> : null}</div>
              </li>
            ))}
          </ul>
          <Pagination page={q.data.page ?? 0} totalPages={q.data.totalPages ?? 0} totalItems={q.data.totalItems ?? 0} size={q.data.size ?? 20} onPage={setPage} />
        </Panel>
      )}
      <ReasonDialog open={resolving !== null} onClose={() => setResolving(null)} title="Résoudre l'exception" confirm="Marquer comme résolue" minLength={1}
        hint="Expliquez comment l'écart a été traité (obligatoire)."
        onSubmit={async (note) => {
          await unwrap(api.POST("/api/v1/organizations/{orgId}/reconciliation/exceptions/{id}/resolve", { params: { path: { orgId, id: resolving!.id! } }, body: { note } }));
          setResolving(null); notify({ kind: "success", text: "Exception résolue." }); void qc.invalidateQueries({ queryKey: keys.scoped(orgId, "reconciliation") });
        }} />
    </>
  );
}

export function ReasonDialog({ open, onClose, title, confirm, hint, minLength, danger, onSubmit }: {
  open: boolean; onClose: () => void; title: string; confirm: string; hint?: string; minLength: number; danger?: boolean; onSubmit: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const tooShort = reason.trim().length < minLength;
  // A new opening starts clean: a reason typed for one item must never be sent for another.
  function close() { setErr(null); setReason(""); onClose(); }
  return (
    <Dialog open={open} onClose={close} title={title}
      footer={<><Button variant="ghost" onClick={close}>Retour</Button><Button type="submit" form="reason-form" variant={danger ? "danger" : "primary"} loading={busy} disabled={tooShort}>{confirm}</Button></>}>
      <form id="reason-form" className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault(); if (tooShort) return; setErr(null); setBusy(true);
        try { await onSubmit(reason.trim()); setReason(""); } catch (x) { setErr(x); } finally { setBusy(false); }
      }}>
        <FormError error={err} />
        <TextAreaField label={minLength > 0 ? "Motif" : "Motif (facultatif)"} required={minLength > 0} maxLength={500} hint={hint} value={reason} onChange={(e) => setReason(e.target.value)} />
      </form>
    </Dialog>
  );
}
