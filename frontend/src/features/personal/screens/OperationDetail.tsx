"use client";
import Link from "next/link";
import { ArrowLeftRight, ChevronLeft, History as HistoryIcon } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { usePersonalToast } from "@/components/personal/PersonalToast";
import { EmptyState, ErrorBanner, Skeleton } from "@/components/personal/States";
import { isApiError } from "@/lib/errors/api-error";
import {
  useCorrectImported, useEditDeclared, useExcludeOperation, useIncludeOperation, useOperationDetail, useTransfersFor, useUnlinkTransfer,
  type Change, type DeclaredEdit, type Operation, type Transfer, type TransferDetail,
} from "../data";
import { minorToEntry, normalizeEntry } from "../history";
import { direction, entryToMinor, formatPersonalMoney, toApiMinor, withinEntryLimit } from "../money";
import { todayInLome } from "../onboarding";
import { longDate, rowStatus, stamp, transferCounterpart } from "../present";
import { Field, OutOfRange, guarded, isValidDate } from "../parts/AddSheet";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const op$ = (id: string) => `/app/personnel/operations/${id}`;

/**
 * Opération (F-Operation, lot P3.4): what the backend knows about one operation, its change history, and the changes
 * the backend accepts for it. Which actions are offered follows the backend's rules (DeclaredTransactionService), so
 * a person is not invited to do what would be refused; the backend still decides, and its refusal is shown as is.
 *
 * - déclarée: modifier (each changed field kept in the history), exclure;
 * - importée: corriger (the line stays intact, excluded and replaced by a declared correction), exclure;
 * - jambe de virement: délier (both operations then count as an expense and an income);
 * - exclue: réintégrer, unless its correction replaces it;
 * - annulée: nothing, it never changes again (D1).
 *
 * Every change sends the version read with the operation (If-Match): a change made elsewhere meanwhile is refused.
 */
export function OperationDetail({ id }: { id: string }) {
  if (!UUID.test(id)) return <NotFound />;
  return <Loaded id={id.toLowerCase()} />;
}

function Loaded({ id }: { id: string }) {
  const detail = useOperationDetail(id);
  if (detail.isPending) return <div className="ps-stack" data-gap="12" aria-busy="true"><Skeleton shape="label" /><Skeleton shape="figure" /><Skeleton shape="block" /></div>;
  if (detail.isError) {
    if (isApiError(detail.error) && (detail.error.status === 404 || detail.error.status === 400)) return <NotFound />;
    return <ErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />;
  }
  const op = detail.data.transaction;
  if (!op?.id) return <NotFound />;
  return <OperationView op={op} changes={detail.data.changes ?? []} />;
}

function NotFound() {
  return (
    <EmptyState title="Opération introuvable" level={1} text="Cette opération n'existe pas ou n'est pas dans votre espace."
      action={<Link href="/app/personnel/historique" className="ps-button" data-variant="quiet">Voir l&apos;historique</Link>} />
  );
}

type Mode = "edit" | "correct" | "exclude" | "include" | "unlink" | null;

function OperationView({ op, changes }: { op: Operation; changes: Change[] }) {
  const [mode, setMode] = useState<Mode>(null);
  // The transfer being unlinked, kept as it was: once the backend unlinks it, the refetched operation has no transfer
  // any more, and the form must stay mounted until its own success callback has run.
  const [unlinking, setUnlinking] = useState<Transfer | null>(null);
  const transfers = useTransfersFor([op]);
  const currency = op.currency ?? "XOF";
  const status = rowStatus(op);
  const isTransfer = Boolean(op.transferId);
  const lookup: TransferDetail | undefined = op.transferId ? transfers.detail(op.transferId) : undefined;
  const transfer = lookup?.status === "ready" ? lookup.transfer : undefined;
  const imported = op.origin === "IMPORT";
  const title = isTransfer ? transferCounterpart(op, transfer) : op.description ?? "Opération";
  const amount = formatPersonalMoney(op.amountMinor ?? 0, currency, { signed: true });

  // What the backend would accept now (same conditions as its refusals).
  const can = {
    edit: !imported && !op.excluded && !op.cancelledAt,
    correct: imported && !op.excluded && !isTransfer,
    exclude: !op.excluded && !op.cancelledAt && !isTransfer,
    include: Boolean(op.excluded) && !op.cancelledAt && !op.correctedByTransactionId,
    unlink: isTransfer && !op.cancelledAt && lookup?.status === "ready" && !transfer?.cancelledAt,
  };
  const close = () => { setMode(null); setUnlinking(null); };

  return (
    <div className="ps-stack" data-gap="24">
      <Link href="/app/personnel/historique" className="ps-back"><ChevronLeft aria-hidden size={20} />Historique</Link>

      <header className="ps-stack ps-op-head" data-gap="8">
        <p className="ps-badge">{isTransfer ? <><ArrowLeftRight aria-hidden size={16} />Virement</> : imported ? "Importée" : "Déclarée par vous"}</p>
        <h1 className="ps-title">{title}</h1>
        <p className={`ps-display ${direction(op.amountMinor ?? 0) === "in" && !status ? "ps-income" : ""}`}>
          {status ? <s>{amount}</s> : amount}
          {status ? <span className="sr-only"> (ne compte pas)</span> : null}
        </p>
        <p className="ps-support">
          {op.bookingDate ? longDate(op.bookingDate) : null}
          {op.accountId ? <> · <Link className="ps-inline-link" href={`/app/personnel/comptes/${op.accountId}`}>{op.accountName}</Link></> : null}
        </p>
      </header>

      <StatusNotice op={op} />

      <dl className="ps-card ps-rows">
        <Row term="Catégorie">{op.categoryName ?? "Sans catégorie"}</Row>
        {!isTransfer ? <Row term="Sens">{direction(op.amountMinor ?? 0) === "in" ? "Entrée d'argent" : "Sortie d'argent"}</Row> : null}
        <Row term="Origine">{imported ? `Importée${op.sourceRowNumber ? `, ligne ${op.sourceRowNumber} du fichier` : ""}` : "Déclarée par vous"}</Row>
        {op.externalRef ? <Row term="Référence">{op.externalRef}</Row> : null}
        {op.createdAt ? <Row term="Enregistrée le">{stamp(op.createdAt)}</Row> : null}
      </dl>

      {isTransfer ? <TransferCard op={op} lookup={lookup} retry={transfers.retry} error={transfers.error} /> : null}

      <section className="ps-stack" data-gap="12" aria-labelledby="ps-op-actions">
        <h2 id="ps-op-actions" className="ps-heading ps-section-title">Que voulez-vous faire ?</h2>
        {mode === null ? (
          <div className="ps-actions">
            {can.edit ? <button type="button" className="ps-button" onClick={() => setMode("edit")}>Modifier</button> : null}
            {can.correct ? <button type="button" className="ps-button" onClick={() => setMode("correct")}>Corriger</button> : null}
            {can.unlink ? <button type="button" className="ps-button" data-variant="quiet" onClick={() => { setUnlinking(transfer ?? null); setMode("unlink"); }}>Délier le virement</button> : null}
            {can.exclude ? <button type="button" className="ps-button" data-variant="quiet" onClick={() => setMode("exclude")}>Exclure des totaux</button> : null}
            {can.include ? <button type="button" className="ps-button" onClick={() => setMode("include")}>Réintégrer</button> : null}
          </div>
        ) : null}
        <WhyNot op={op} can={can} transfer={transfer} />
        {mode === "edit" ? <AmountForm kind="edit" op={op} onDone={close} /> : null}
        {mode === "correct" ? <AmountForm kind="correct" op={op} onDone={close} /> : null}
        {mode === "exclude" ? <ExcludeForm op={op} onDone={close} /> : null}
        {mode === "include" ? <IncludeForm op={op} onDone={close} /> : null}
        {mode === "unlink" && unlinking ? <UnlinkForm transfer={unlinking} onDone={close} /> : null}
      </section>

      <ChangeHistory op={op} changes={changes} />
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return <div className="ps-row"><dt className="ps-muted">{term}</dt><dd>{children}</dd></div>;
}

/** Cancelled, excluded, corrected: said in words, with the reason the backend kept, and a link to the other row. */
function StatusNotice({ op }: { op: Operation }) {
  const lines: ReactNode[] = [];
  if (op.cancelledAt) {
    lines.push(<p key="c" className="ps-body">Annulée le {stamp(op.cancelledAt)}{op.cancellationReason ? ` : « ${op.cancellationReason} »` : ""}. Elle ne compte nulle part et ne peut plus changer.</p>);
  } else if (op.excluded) {
    lines.push(<p key="e" className="ps-body">Exclue des totaux{op.exclusionReason ? ` : « ${op.exclusionReason} »` : ""}. Elle reste visible et ne compte nulle part.</p>);
  }
  if (op.correctedByTransactionId) {
    lines.push(<p key="by" className="ps-support">Une correction la remplace dans les totaux. <Link className="ps-inline-link" href={op$(op.correctedByTransactionId)}>Voir la correction</Link></p>);
  }
  if (op.correctsTransactionId) {
    lines.push(<p key="of" className="ps-support">Elle corrige une ligne importée, restée intacte. <Link className="ps-inline-link" href={op$(op.correctsTransactionId)}>Voir la ligne d&apos;origine</Link></p>);
  }
  if (lines.length === 0) return null;
  return <div className="ps-card ps-stack ps-status-note" data-gap="8" data-status={rowStatus(op) ?? undefined}>{lines}</div>;
}

/** The backend's transfer: both sides and its fee, each side linking to its own operation. */
function TransferCard({ op, lookup, retry, error }: { op: Operation; lookup?: TransferDetail; retry: () => void; error: unknown }) {
  if (!lookup || lookup.status === "loading") return <Skeleton shape="block" />;
  if (lookup.status === "failed") {
    return (
      <div className="ps-banner" data-tone="danger" role="alert">
        <div className="ps-grow">
          <p className="ps-body">Les détails du virement n&apos;ont pas pu être chargés.</p>
          <p className="ps-support">L&apos;autre compte et les frais manquent ; le montant affiché reste exact.</p>
          {isApiError(error) && error.traceId ? <p className="ps-caption">Réf. {error.traceId}</p> : null}
        </div>
        <button type="button" className="ps-button" data-variant="quiet" data-size="small" onClick={retry}>Réessayer</button>
      </div>
    );
  }
  const t = lookup.transfer;
  const side = (leg: Operation | undefined, label: string) => leg ? (
    <Row term={label}>
      {leg.id && leg.id !== op.id ? <Link className="ps-inline-link" href={op$(leg.id)}>{leg.accountName}</Link> : leg.accountName}
      {" · "}{formatPersonalMoney(leg.amountMinor ?? 0, leg.currency ?? "XOF", { signed: true })}
    </Row>
  ) : null;
  return (
    <section aria-labelledby="ps-op-transfer">
      <h2 id="ps-op-transfer" className="ps-heading ps-section-title">Le virement</h2>
      <dl className="ps-card ps-rows">
        {side(t.outgoing, "Depuis")}
        {side(t.incoming, "Vers")}
        <Row term="Frais">{t.feeMinor ? formatPersonalMoney(t.feeMinor, t.outgoing?.currency ?? "XOF") : "Aucun"}</Row>
        {t.cancelledAt ? <Row term="Annulé le">{stamp(t.cancelledAt)}</Row> : null}
      </dl>
      <p className="ps-caption ps-muted">Un virement déplace votre argent : il ne compte ni en entrée ni en sortie. Ses frais comptent à part.</p>
    </section>
  );
}

/** Says why an expected action is missing, rather than leaving a person to guess. */
function WhyNot({ op, can, transfer }: { op: Operation; can: Record<string, boolean>; transfer?: Transfer }) {
  let text: string | null = null;
  if (op.cancelledAt) text = "Une opération annulée reste dans l'historique telle quelle : elle ne se modifie plus.";
  else if (op.excluded && op.correctedByTransactionId) text = "Pour la réintégrer, excluez d'abord sa correction : la même somme ne peut pas compter deux fois.";
  else if (op.excluded && op.origin !== "IMPORT") text = "Pour la modifier, réintégrez-la d'abord.";
  else if (op.excluded) text = "Pour la corriger, réintégrez-la d'abord.";
  else if (op.transferId && transfer?.cancelledAt) text = "Ce virement est annulé : il reste dans l'historique tel quel.";
  else if (op.transferId) text = op.origin === "IMPORT"
    ? "Pour corriger ou exclure cette ligne, déliez d'abord le virement."
    : "Pour exclure cette opération, déliez d'abord le virement.";
  const none = !Object.values(can).some(Boolean);
  if (!text && !none) return null;
  return <p className="ps-support">{text ?? "Aucune modification n'est possible pour cette opération."}</p>;
}

// ------------------------------------------------------------------ forms

/**
 * Modifier (a declared operation) or Corriger (an imported line). Same fields; the amount is typed as text and turned
 * into minor units only by [entryToMinor] (exact, no floating point), the sign from « Sens ». A transfer leg keeps its
 * direction (backend rule), so « Sens » is not offered for it.
 */
function AmountForm({ kind, op, onDone }: { kind: "edit" | "correct"; op: Operation; onDone: () => void }) {
  const edit = useEditDeclared();
  const correct = useCorrectImported();
  const mutation = kind === "edit" ? edit : correct;
  const notify = usePersonalToast();
  const today = todayInLome();
  const currency = op.currency ?? "XOF";
  const startIn = direction(op.amountMinor ?? 0) === "in";
  const [incoming, setIncoming] = useState(startIn);
  const [entry, setEntry] = useState(() => minorToEntry(op.amountMinor ?? 0, currency));
  const [date, setDate] = useState(op.bookingDate ?? today);
  const [label, setLabel] = useState(op.description ?? "");
  const [reason, setReason] = useState("");
  const [outOfRange, setOutOfRange] = useState(false);
  const [unchanged, setUnchanged] = useState(false);
  const ids = { sens: useId(), amount: useId(), date: useId(), label: useId(), reason: useId() };

  const parsed = parseEntry(entry, currency);
  const signed = parsed === null ? null : incoming ? parsed : -parsed;
  const validDate = isValidDate(date, today);
  const trimmedReason = reason.trim();
  const reasonOk = kind === "edit" ? trimmedReason.length <= 500 : trimmedReason.length >= 3 && trimmedReason.length <= 500;
  const labelOk = label.trim().length > 0 && label.trim().length <= 500;
  const tooLarge = signed !== null && !withinEntryLimit(signed);
  const ready = parsed !== null && parsed > 0n && validDate && labelOk && reasonOk && !mutation.isPending;

  const touch = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setOutOfRange(false); setUnchanged(false); mutation.reset(); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready || signed === null) return;
    const amountMinor = guarded(() => toApiMinor(signed), () => setOutOfRange(true));
    if (amountMinor === null) return;
    if (kind === "edit") {
      const changes: DeclaredEdit = {};
      if (date !== op.bookingDate) changes.bookingDate = date;
      if (String(amountMinor) !== String(op.amountMinor)) changes.amountMinor = amountMinor;
      if (label.trim() !== op.description) changes.description = label.trim();
      if (Object.keys(changes).length === 0) { setUnchanged(true); return; }
      edit.mutate({ id: op.id!, version: op.version!, changes, reason: trimmedReason || null }, {
        onSuccess: () => { notify({ text: "Modification enregistrée : l'ancienne valeur reste dans l'historique." }); onDone(); },
      });
    } else {
      correct.mutate({ id: op.id!, version: op.version!, input: { bookingDate: date, amountMinor, description: label.trim(), reason: trimmedReason } }, {
        onSuccess: () => { notify({ text: "Correction enregistrée : la ligne importée reste intacte, exclue des totaux." }); onDone(); },
      });
    }
  };

  return (
    <form className="ps-card ps-stack ps-op-form" data-gap="16" onSubmit={submit} aria-labelledby={`${ids.amount}-title`}>
      <h3 id={`${ids.amount}-title`} className="ps-heading">{kind === "edit" ? "Modifier l'opération" : "Corriger la ligne importée"}</h3>
      {kind === "correct" ? (
        <p className="ps-support">La ligne importée ne change pas : elle sera exclue des totaux et remplacée par une opération déclarée, avec les valeurs ci-dessous.</p>
      ) : null}
      {!op.transferId ? (
        <div role="radiogroup" aria-labelledby={ids.sens} className="ps-segmented">
          <span id={ids.sens} className="sr-only">Sens</span>
          <label className="ps-segment"><input type="radio" name={ids.sens} checked={!incoming} onChange={() => touch(setIncoming)(false)} /><span>Sortie</span></label>
          <label className="ps-segment"><input type="radio" name={ids.sens} checked={incoming} onChange={() => touch(setIncoming)(true)} /><span>Entrée</span></label>
        </div>
      ) : (
        <p className="ps-caption ps-muted">Une opération de virement garde son sens ({startIn ? "entrée" : "sortie"}).</p>
      )}
      <Field id={ids.amount} label={`Montant (${currency === "XOF" || currency === "XAF" ? "FCFA" : currency})`}>
        <input id={ids.amount} className="ps-input ps-input-amount" inputMode="decimal" autoComplete="off" value={entry}
          aria-invalid={parsed === null || tooLarge || undefined} aria-describedby={`${ids.amount}-hint`} onChange={(e) => touch(setEntry)(e.target.value)} />
        <p id={`${ids.amount}-hint`} className="ps-caption ps-muted">
          {parsed === null ? "Saisissez un montant, par exemple 25000 ou 12,50." : `Sera enregistré : ${formatPersonalMoney(signed!, currency, { signed: true })}`}
        </p>
      </Field>
      {tooLarge ? <OutOfRange /> : null}
      <Field id={ids.date} label="Date">
        <input id={ids.date} type="date" className="ps-input" value={date} min="2000-01-01" max={today} onChange={(e) => touch(setDate)(e.target.value)} />
        {!validDate ? <p className="ps-support" role="alert">Choisissez une date entre le 1er janvier 2000 et aujourd&apos;hui.</p> : null}
      </Field>
      <Field id={ids.label} label="Libellé">
        <input id={ids.label} className="ps-input" value={label} maxLength={500} autoComplete="off" aria-invalid={!labelOk || undefined} onChange={(e) => touch(setLabel)(e.target.value)} />
      </Field>
      <Field id={ids.reason} label={kind === "edit" ? "Motif (facultatif)" : "Motif"}>
        <textarea id={ids.reason} className="ps-input" rows={2} maxLength={500} value={reason} aria-describedby={`${ids.reason}-hint`} onChange={(e) => touch(setReason)(e.target.value)} />
        <p id={`${ids.reason}-hint`} className="ps-caption ps-muted">{kind === "edit" ? "Gardé dans l'historique, à côté de l'ancienne valeur." : "Obligatoire, 3 caractères au moins. Gardé dans l'historique."}</p>
      </Field>
      {outOfRange && !tooLarge ? <OutOfRange /> : null}
      {unchanged ? <p className="ps-support" role="status">Rien n&apos;a changé : il n&apos;y a rien à enregistrer.</p> : null}
      {mutation.isError ? <ErrorBanner error={mutation.error} /> : null}
      <div className="ps-actions">
        <button type="submit" className="ps-button" disabled={!ready || tooLarge}>
          {mutation.isPending ? "Enregistrement…" : kind === "edit" ? "Enregistrer la modification" : "Enregistrer la correction"}
        </button>
        <button type="button" className="ps-button" data-variant="quiet" disabled={mutation.isPending} onClick={onDone}>Fermer</button>
      </div>
    </form>
  );
}

/** Minor units from the field's text, or null when it is not an amount (never rounded). */
function parseEntry(text: string, currency: string): bigint | null {
  try {
    return entryToMinor(normalizeEntry(text), currency);
  } catch {
    return null;
  }
}

function ExcludeForm({ op, onDone }: { op: Operation; onDone: () => void }) {
  const exclude = useExcludeOperation();
  const notify = usePersonalToast();
  const [reason, setReason] = useState("");
  const id = useId();
  const r = reason.trim();
  const ok = r.length >= 3 && r.length <= 500;
  return (
    <form className="ps-card ps-stack ps-op-form" data-gap="12" aria-labelledby={`${id}-title`}
      onSubmit={(e) => { e.preventDefault(); if (ok) exclude.mutate({ id: op.id!, version: op.version!, reason: r }, { onSuccess: () => { notify({ text: "Opération exclue des totaux." }); onDone(); } }); }}>
      <h3 id={`${id}-title`} className="ps-heading">Exclure des totaux</h3>
      <p className="ps-support">Elle ne comptera plus nulle part, mais restera visible, marquée exclue, avec votre motif. Vous pourrez la réintégrer.</p>
      <Field id={id} label="Motif">
        <textarea id={id} className="ps-input" rows={2} maxLength={500} value={reason} aria-describedby={`${id}-hint`} onChange={(e) => { setReason(e.target.value); exclude.reset(); }} />
        <p id={`${id}-hint`} className="ps-caption ps-muted">Obligatoire, 3 caractères au moins.</p>
      </Field>
      {exclude.isError ? <ErrorBanner error={exclude.error} /> : null}
      <div className="ps-actions">
        <button type="submit" className="ps-button" data-tone="danger" disabled={!ok || exclude.isPending}>{exclude.isPending ? "Exclusion…" : "Exclure"}</button>
        <button type="button" className="ps-button" data-variant="quiet" disabled={exclude.isPending} onClick={onDone}>Garder</button>
      </div>
    </form>
  );
}

function IncludeForm({ op, onDone }: { op: Operation; onDone: () => void }) {
  const include = useIncludeOperation();
  const notify = usePersonalToast();
  const [reason, setReason] = useState("");
  const id = useId();
  const r = reason.trim();
  return (
    <form className="ps-card ps-stack ps-op-form" data-gap="12" aria-labelledby={`${id}-title`}
      onSubmit={(e) => { e.preventDefault(); include.mutate({ id: op.id!, version: op.version!, reason: r || null }, { onSuccess: () => { notify({ text: "Opération réintégrée : elle compte de nouveau." }); onDone(); } }); }}>
      <h3 id={`${id}-title`} className="ps-heading">Réintégrer</h3>
      <p className="ps-support">Elle comptera de nouveau dans les soldes et les totaux.</p>
      <Field id={id} label="Motif (facultatif)">
        <textarea id={id} className="ps-input" rows={2} maxLength={500} value={reason} onChange={(e) => { setReason(e.target.value); include.reset(); }} />
      </Field>
      {include.isError ? <ErrorBanner error={include.error} /> : null}
      <div className="ps-actions">
        <button type="submit" className="ps-button" disabled={include.isPending}>{include.isPending ? "Réintégration…" : "Réintégrer"}</button>
        <button type="button" className="ps-button" data-variant="quiet" disabled={include.isPending} onClick={onDone}>Garder exclue</button>
      </div>
    </form>
  );
}

function UnlinkForm({ transfer, onDone }: { transfer: Transfer; onDone: () => void }) {
  const unlink = useUnlinkTransfer();
  const notify = usePersonalToast();
  const id = useId();
  return (
    <div className="ps-card ps-stack ps-op-form" data-gap="12" role="group" aria-labelledby={id}>
      <h3 id={id} className="ps-heading">Délier le virement</h3>
      <p className="ps-support">
        Les deux opérations restent. Elles compteront de nouveau comme une sortie ({transfer.outgoing?.accountName}) et une
        entrée ({transfer.incoming?.accountName}), et ne formeront plus un virement avec ses frais.
      </p>
      {unlink.isError ? <ErrorBanner error={unlink.error} /> : null}
      <div className="ps-actions">
        <button type="button" className="ps-button" data-tone="danger" disabled={unlink.isPending}
          onClick={() => unlink.mutate(transfer.id!, { onSuccess: () => { notify({ text: "Virement délié : les deux opérations comptent de nouveau." }); onDone(); } })}>
          {unlink.isPending ? "Déliaison…" : "Délier"}
        </button>
        <button type="button" className="ps-button" data-variant="quiet" disabled={unlink.isPending} onClick={onDone}>Garder lié</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ change history

const FIELD: Record<string, string> = {
  bookingDate: "Date", valueDate: "Date de valeur", amountMinor: "Montant", description: "Libellé", transactionType: "Type",
  category: "Catégorie", internalReference: "Référence",
};
const INTEGER = /^-?\d+$/;

/** One sentence per change the backend recorded, oldest first, with its reason. Amounts are formatted from the exact text. */
export function describeChange(c: Change, currency: string): string {
  const field = c.field ?? "";
  if (field === "excluded") return c.newValue === "true" ? "Exclue des totaux" : "Réintégrée dans les totaux";
  if (field === "cancelled") return "Annulée";
  const show = (v: string | null | undefined) => {
    if (v == null || v === "") return field === "category" ? "sans catégorie" : "vide";
    if (field === "amountMinor" && INTEGER.test(v)) return formatPersonalMoney(v, currency, { signed: true });
    if ((field === "bookingDate" || field === "valueDate") && /^\d{4}-\d{2}-\d{2}$/.test(v)) return longDate(v);
    return `« ${v} »`;
  };
  return `${FIELD[field] ?? field} : ${show(c.oldValue)} → ${show(c.newValue)}`;
}

function ChangeHistory({ op, changes }: { op: Operation; changes: Change[] }) {
  const currency = op.currency ?? "XOF";
  return (
    <section aria-labelledby="ps-op-history">
      <h2 id="ps-op-history" className="ps-heading ps-section-title"><HistoryIcon aria-hidden size={20} /> Historique</h2>
      <ol className="ps-card ps-rows ps-history">
        {op.createdAt ? <li className="ps-history-item"><span className="ps-body">{op.origin === "IMPORT" ? "Importée" : "Enregistrée"}</span><span className="ps-caption ps-muted">{stamp(op.createdAt)}</span></li> : null}
        {changes.map((c, i) => (
          <li key={`${c.changedAt}-${c.field}-${i}`} className="ps-history-item">
            <span className="ps-body">{describeChange(c, currency)}</span>
            <span className="ps-caption ps-muted">{c.changedAt ? stamp(c.changedAt) : ""}{c.reason ? ` · Motif : « ${c.reason} »` : ""}</span>
          </li>
        ))}
      </ol>
      {changes.length === 0 ? <p className="ps-caption ps-muted">Aucune modification depuis.</p> : null}
    </section>
  );
}
