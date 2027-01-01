"use client";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { Keypad } from "@/components/personal/Keypad";
import { usePersonalToast } from "@/components/personal/PersonalToast";
import { EmptyState, ErrorBanner, Skeleton } from "@/components/personal/States";
import { Segmented } from "@/components/personal/Segmented";
import { newIdempotencyKey } from "@/lib/api/client";
import {
  TRANSFER_UNDO_REASON, UNDO_REASON, useBalances, useCancelOperation, useCancelTransfer, useCategories, useCreateTransfer,
  useDeclareOperation, type AccountBalance, type Category,
} from "../data";
import { entryToMinor, formatPersonalMoney, toApiMinor, withinEntryLimit } from "../money";
import { todayInLome } from "../onboarding";
import { byWalletOrder, currencyLabel, shortDate } from "../present";

export type AddKind = "expense" | "income" | "transfer";
const KINDS: { value: AddKind; label: string }[] = [
  { value: "expense", label: "Dépense" },
  { value: "income", label: "Entrée" },
  { value: "transfer", label: "Virement" },
];

/**
 * « Ajouter » (F-Add, F-Transfer, lot P3.3). Everything is saved by the backend before the sheet closes; the toast then
 * repeats the backend's values and offers « Annuler », which is the backend's traced cancellation (D1), never a local
 * rollback. The sheet's body is mounted only while open (BottomSheet), so each opening starts from a clean intent.
 */
export function AddSheetBody({ onDone, initialKind = "expense" }: { onDone: () => void; initialKind?: AddKind }) {
  const [kind, setKind] = useState<AddKind>(initialKind);
  const balances = useBalances();
  if (balances.isPending) return <Skeleton shape="block" />;
  if (balances.isError) return <ErrorBanner error={balances.error} onRetry={() => void balances.refetch()} />;
  const accounts = [...(balances.data.accounts ?? [])].sort(byWalletOrder);
  const toAccounts = <Link href="/app/personnel/comptes" className="ps-button" data-variant="quiet" onClick={onDone}>Ajouter un compte</Link>;
  // Every account archived: there is nowhere to record an operation yet.
  if (accounts.length === 0) return <EmptyState title="Aucun compte actif" text="Une opération se range dans un compte : ajoutez-en un d'abord." action={toAccounts} />;
  return (
    <div className="ps-stack" data-gap="16">
      <Segmented label="Type d'opération" value={kind} onChange={setKind} options={KINDS} />
      {kind === "transfer" ? (
        accounts.length < 2
          ? <EmptyState title="Il faut deux comptes" text="Un virement relie deux de vos comptes : ajoutez d'abord un deuxième compte." action={toAccounts} />
          : <TransferForm accounts={accounts} onDone={onDone} />
      ) : (
        <OperationForm key={kind} kind={kind} accounts={accounts} onDone={onDone} />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ income and expense

function OperationForm({ kind, accounts, onDone }: { kind: "expense" | "income"; accounts: AccountBalance[]; onDone: () => void }) {
  const today = todayInLome();
  const categories = useCategories();
  const declare = useDeclareOperation();
  const cancel = useCancelOperation();
  const notify = usePersonalToast();
  const [accountId, setAccountId] = useState(() => (accounts.find((a) => a.sourceType === "CASH") ?? accounts[0])!.accountId!);
  const [entry, setEntry] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [date, setDate] = useState(today);
  const [label, setLabel] = useState("");
  const [intentKey, setIntentKey] = useState(newIdempotencyKey);
  const ids = { account: useId(), category: useId(), date: useId(), label: useId() };

  const account = accounts.find((a) => a.accountId === accountId)!;
  const currency = account.currency ?? "XOF";
  const minor = entry === "" ? 0n : entryToMinor(entry, currency);
  // The sign is the chosen kind (what the backend stores), not a computation.
  const signed = kind === "expense" ? -minor : minor;
  const choices = (categories.data ?? []).filter((c) => fitsKind(c, kind));
  const category = choices.find((c) => c.id === categoryId);
  const fallbackLabel = category?.name ?? (kind === "expense" ? "Dépense" : "Entrée");
  const validDate = isValidDate(date, today);
  const canSave = minor > 0n && withinEntryLimit(signed) && validDate && !declare.isPending;
  const [outOfRange, setOutOfRange] = useState(false);

  const edit = (apply: () => void) => { apply(); setIntentKey(newIdempotencyKey()); declare.reset(); setOutOfRange(false); };
  const save = () => {
    const amountMinor = guarded(() => toApiMinor(signed), () => setOutOfRange(true));
    if (amountMinor === null) return;
    declare.mutate(
      {
        accountId, bookingDate: date, amountMinor, currency,
        description: label.trim() || fallbackLabel, categoryId: categoryId || null, idempotencyKey: intentKey,
      },
      {
        onSuccess: (saved) => {
          const what = kind === "expense" ? "Dépense enregistrée" : "Entrée enregistrée";
          notify({
            text: `${what} : ${formatPersonalMoney(saved.amountMinor ?? 0, saved.currency ?? currency, { signed: true })}`,
            action: saved.id && saved.version != null ? {
              label: "Annuler",
              run: () => cancel.mutateAsync({ id: saved.id!, version: saved.version!, reason: UNDO_REASON }).then(
                () => notify({ text: "Opération annulée : elle reste dans l'historique, barrée." }),
                () => notify({ text: "L'annulation a échoué : l'opération est toujours enregistrée." }),
              ),
            } : undefined,
          });
          onDone();
        },
      },
    );
  };

  return (
    <form className="ps-stack" data-gap="16" onSubmit={(e) => { e.preventDefault(); if (canSave) save(); }}>
      <div className="ps-amount">
        <output aria-live="polite" aria-label="Montant saisi">{formatPersonalMoney(signed, currency, { signed: minor > 0n })}</output>
      </div>
      <Keypad value={entry} currency={currency} onChange={(v) => edit(() => setEntry(v))} />
      <Field id={ids.account} label="Compte">
        <select id={ids.account} className="ps-input" value={accountId}
          onChange={(e) => edit(() => { const next = accounts.find((a) => a.accountId === e.target.value)!; if (next.currency !== currency) setEntry(""); setAccountId(next.accountId!); })}>
          {accounts.map((a) => <option key={a.accountId} value={a.accountId}>{a.accountName} · {currencyLabel(a.currency ?? "")}</option>)}
        </select>
      </Field>
      <Field id={ids.category} label="Catégorie">
        <select id={ids.category} className="ps-input" value={categoryId} disabled={categories.isPending}
          onChange={(e) => edit(() => setCategoryId(e.target.value))}>
          <option value="">Sans catégorie</option>
          {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {categories.isError ? <p className="ps-support">Les catégories n&apos;ont pas pu être chargées : vous pouvez enregistrer sans.</p> : null}
      </Field>
      <Field id={ids.date} label="Date">
        <input id={ids.date} type="date" className="ps-input" value={date} min="2000-01-01" max={today} onChange={(e) => edit(() => setDate(e.target.value))} />
        {!validDate ? <p className="ps-support" role="alert">Choisissez une date entre le 1er janvier 2000 et aujourd&apos;hui.</p> : null}
      </Field>
      <Field id={ids.label} label="Libellé">
        <input id={ids.label} className="ps-input" value={label} maxLength={500} autoComplete="off" placeholder={fallbackLabel}
          aria-describedby={`${ids.label}-hint`} onChange={(e) => edit(() => setLabel(e.target.value))} />
        <p id={`${ids.label}-hint`} className="ps-caption ps-muted">Vide, il prendra « {fallbackLabel} ».</p>
      </Field>
      {outOfRange ? <OutOfRange /> : null}
      {declare.isError ? <ErrorBanner error={declare.error} onRetry={save} /> : null}
      <button aria-busy={declare.isPending} type="submit" className="ps-button" disabled={!canSave} aria-describedby={minor === 0n ? `${ids.account}-why` : undefined}>
        {declare.isPending ? "Enregistrement…" : kind === "expense" ? "Enregistrer la dépense" : "Enregistrer l'entrée"}
      </button>
      {minor === 0n ? <p id={`${ids.account}-why`} className="ps-caption">Saisissez d&apos;abord un montant.</p> : null}
      <p className="ps-caption ps-muted">Déclarée par vous. Annulée, elle reste visible dans l&apos;historique, barrée, et ne compte plus.</p>
    </form>
  );
}

/** Same rule as the backend (CATEGORY_KIND_MISMATCH): income categories hold money in, expense ones money out. */
export function fitsKind(c: Category, kind: "expense" | "income"): boolean {
  return c.kind === "ANY" || c.kind === (kind === "expense" ? "EXPENSE" : "INCOME");
}

// ------------------------------------------------------------------ transfer

function TransferForm({ accounts, onDone }: { accounts: AccountBalance[]; onDone: () => void }) {
  const today = todayInLome();
  const create = useCreateTransfer();
  const cancel = useCancelTransfer();
  const notify = usePersonalToast();
  const [fromId, setFromId] = useState(accounts[0]!.accountId!);
  const [toId, setToId] = useState(accounts[1]!.accountId!);
  const [sent, setSent] = useState("");
  const [received, setReceived] = useState("");
  const [withFee, setWithFee] = useState(false);
  const [editing, setEditing] = useState<"sent" | "received">("sent");
  const [date, setDate] = useState(today);
  const [reviewing, setReviewing] = useState(false);
  const [intentKey, setIntentKey] = useState(newIdempotencyKey);
  const ids = { from: useId(), to: useId(), date: useId(), fee: useId() };

  const from = accounts.find((a) => a.accountId === fromId)!;
  const to = accounts.find((a) => a.accountId === toId)!;
  const fromCur = from.currency ?? "XOF";
  const toCur = to.currency ?? "XOF";
  const crossCurrency = fromCur !== toCur;
  // Between currencies what arrived is always asked (no rate); in one currency only when a fee was taken.
  const asksReceived = crossCurrency || withFee;
  const sentMinor = sent === "" ? 0n : entryToMinor(sent, fromCur);
  const receivedMinor = received === "" ? 0n : entryToMinor(received, toCur);
  const sameAccount = fromId === toId;
  const receivedTooHigh = !crossCurrency && withFee && receivedMinor > sentMinor;
  const validDate = isValidDate(date, today);
  const ready = sentMinor > 0n && withinEntryLimit(sentMinor) && !sameAccount && validDate
    && (!asksReceived || (receivedMinor > 0n && withinEntryLimit(receivedMinor) && !receivedTooHigh));
  const [outOfRange, setOutOfRange] = useState(false);

  const edit = (apply: () => void) => { apply(); setIntentKey(newIdempotencyKey()); create.reset(); setOutOfRange(false); };
  const pick = (setter: (id: string) => void, id: string) => edit(() => { setter(id); setSent(""); setReceived(""); setEditing("sent"); });

  const save = () => {
    const amounts = guarded(
      () => ({ sent: toApiMinor(sentMinor), received: asksReceived ? toApiMinor(receivedMinor) : null }),
      () => setOutOfRange(true),
    );
    if (amounts === null) return;
    create.mutate(
      {
        fromAccountId: fromId, toAccountId: toId, amountMinor: amounts.sent,
        receivedAmountMinor: amounts.received, bookingDate: date, idempotencyKey: intentKey,
      },
      {
        onSuccess: (t) => {
          const fee = t.feeMinor ? ` · frais ${formatPersonalMoney(t.feeMinor, t.outgoing?.currency ?? fromCur)}` : "";
          notify({
            text: `Virement enregistré${fee}`,
            action: t.id ? {
              label: "Annuler",
              run: () => cancel.mutateAsync({ id: t.id!, reason: TRANSFER_UNDO_REASON }).then(
                () => notify({ text: "Virement annulé : il reste dans l'historique, barré, avec ses frais." }),
                () => notify({ text: "L'annulation a échoué : le virement est toujours enregistré." }),
              ),
            } : undefined,
          });
          onDone();
        },
      },
    );
  };

  if (reviewing) {
    return (
      <div className="ps-stack" data-gap="16">
        <h3 className="ps-heading ps-review-title">Vérifiez avant de valider</h3>
        <dl className="ps-card ps-rows ps-compare" aria-label="Récapitulatif du virement">
          <Row term="De">{from.accountName}</Row>
          <Row term="Vers">{to.accountName}</Row>
          <Row term="Envoyé">{formatPersonalMoney(sentMinor, fromCur)}</Row>
          <Row term="Reçu">{formatPersonalMoney(asksReceived ? receivedMinor : sentMinor, toCur)}</Row>
          {!crossCurrency && withFee && sentMinor > receivedMinor ? (
            // Preview of what was typed (amendment 3); the backend's fee is what the confirmation repeats.
            <Row term="Frais prévus">{formatPersonalMoney(sentMinor - receivedMinor, fromCur)}</Row>
          ) : null}
          <Row term="Date">{date === today ? "Aujourd'hui" : shortDate(date)}</Row>
        </dl>
        <p className="ps-caption ps-muted">
          Un virement déplace votre argent : il ne compte ni en entrée ni en sortie. Les frais éventuels sont comptés à part,
          en frais de virement.{crossCurrency ? " Entre deux devises, aucun taux n'est calculé : seuls vos deux montants comptent." : ""}
        </p>
        {outOfRange ? <OutOfRange /> : null}
        {create.isError ? <ErrorBanner error={create.error} onRetry={save} /> : null}
        <button aria-busy={create.isPending} type="button" className="ps-button" disabled={create.isPending} onClick={save}>
          {create.isPending ? "Enregistrement…" : "Valider le virement"}
        </button>
        <button type="button" className="ps-button" data-variant="quiet" disabled={create.isPending} onClick={() => { setReviewing(false); create.reset(); }}>
          Modifier
        </button>
      </div>
    );
  }

  const missing = sentMinor === 0n ? "Saisissez d'abord le montant envoyé." : asksReceived && receivedMinor === 0n ? "Saisissez aussi le montant reçu." : null;
  const activeCur = editing === "received" ? toCur : fromCur;
  return (
    <form className="ps-stack" data-gap="16" onSubmit={(e) => { e.preventDefault(); if (ready) setReviewing(true); }}>
      <div className="ps-pair ps-pair-fields">
        <Field id={ids.from} label="De">
          <select id={ids.from} className="ps-input" value={fromId} onChange={(e) => pick(setFromId, e.target.value)}>
            {accounts.map((a) => <option key={a.accountId} value={a.accountId}>{a.accountName} · {currencyLabel(a.currency ?? "")}</option>)}
          </select>
        </Field>
        <Field id={ids.to} label="Vers">
          <select id={ids.to} className="ps-input" value={toId} onChange={(e) => pick(setToId, e.target.value)}
            aria-invalid={sameAccount || undefined} aria-describedby={sameAccount ? `${ids.to}-same` : undefined}>
            {accounts.map((a) => <option key={a.accountId} value={a.accountId}>{a.accountName} · {currencyLabel(a.currency ?? "")}</option>)}
          </select>
        </Field>
      </div>
      {sameAccount ? <p id={`${ids.to}-same`} className="ps-support" role="alert">Choisissez deux comptes différents.</p> : null}

      {!crossCurrency ? (
        <label className="ps-choice" htmlFor={ids.fee}>
          <input id={ids.fee} type="checkbox" checked={withFee}
            onChange={(e) => edit(() => { setWithFee(e.target.checked); setReceived(""); setEditing(e.target.checked ? "received" : "sent"); })} />
          <span className="ps-body">Des frais ont été retenus (le montant reçu est plus petit)</span>
        </label>
      ) : null}

      {asksReceived ? (
        <div role="group" aria-label="Montant à saisir" className="ps-pair">
          <AmountButton label="Envoyé" active={editing === "sent"} onClick={() => setEditing("sent")}>{formatPersonalMoney(sentMinor, fromCur)}</AmountButton>
          <AmountButton label="Reçu" active={editing === "received"} onClick={() => setEditing("received")}>{formatPersonalMoney(receivedMinor, toCur)}</AmountButton>
        </div>
      ) : (
        <div className="ps-amount"><output aria-live="polite" aria-label="Montant envoyé">{formatPersonalMoney(sentMinor, fromCur)}</output></div>
      )}
      <Keypad
        key={`${editing}-${activeCur}`}
        value={editing === "received" ? received : sent}
        currency={activeCur}
        onChange={(v) => edit(() => (editing === "received" ? setReceived(v) : setSent(v)))}
      />
      {receivedTooHigh ? <p className="ps-support" role="alert">Dans une même devise, le montant reçu ne peut pas dépasser le montant envoyé.</p> : null}
      {crossCurrency ? <p className="ps-caption ps-muted">Vers un compte en {currencyLabel(toCur)}, indiquez ce que vous avez reçu : aucun taux n&apos;est inventé.</p> : null}

      <Field id={ids.date} label="Date">
        <input id={ids.date} type="date" className="ps-input" value={date} min="2000-01-01" max={today} onChange={(e) => edit(() => setDate(e.target.value))} />
        {!validDate ? <p className="ps-support" role="alert">Choisissez une date entre le 1er janvier 2000 et aujourd&apos;hui.</p> : null}
      </Field>
      <button type="submit" className="ps-button" disabled={!ready} aria-describedby={missing ? `${ids.from}-why` : undefined}>Vérifier le virement</button>
      {missing ? <p id={`${ids.from}-why`} className="ps-caption">{missing}</p> : null}
    </form>
  );
}

function AmountButton({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="ps-amount-button" aria-pressed={active} onClick={onClick}>
      <span className="ps-label">{label}</span>
      <span className="ps-amount-value">{children}</span>
    </button>
  );
}

export function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="ps-field">
      <label htmlFor={id} className="ps-label">{label}</label>
      {children}
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return <div className="ps-row"><dt className="ps-muted">{term}</dt><dd>{children}</dd></div>;
}

/** Runs a conversion that refuses rather than rounds; on refusal nothing is sent and the form says why. */
export function guarded<T>(convert: () => T, onRefused: () => void): T | null {
  try {
    return convert();
  } catch (e) {
    if (e instanceof RangeError || e instanceof TypeError) { onRefused(); return null; }
    throw e;
  }
}

export function OutOfRange() {
  return <p className="ps-support" role="alert">Ce montant dépasse la limite de saisie : rien n&apos;a été envoyé.</p>;
}

export const isValidDate = (d: string, today: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= "2000-01-01" && d <= today;
