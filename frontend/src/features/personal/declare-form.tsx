"use client";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Keypad } from "@/components/personal/Keypad";
import { ErrorBanner } from "@/components/personal/States";
import { newIdempotencyKey } from "@/lib/api/client";
import type { PersonalSchemas } from "./api";
import { entryToMinor, formatPersonalMoney, toApiMinor, withinEntryLimit } from "./money";
import { todayInLome } from "./onboarding";
import { SEND_NOW } from "./data";

type Declared = PersonalSchemas["BalanceDeclarationView"];
export interface DeclareIntent { balanceMinor: number; asOfDate: string; idempotencyKey: string }

/**
 * One balance declaration: keypad, « découvert » switch (the backend accepts a negative balance), evening date, and a
 * save that keeps one Idempotency-Key per intent (a new one as soon as the amount, sign or date changes). The value
 * sent is the exact conversion of what was typed; nothing is computed from other figures.
 */
export function useDeclareBalanceForm({ currency, submit, onSaved }: {
  currency: string;
  submit: (intent: DeclareIntent) => Promise<Declared>;
  onSaved: (declared: Declared) => void;
}) {
  const today = todayInLome();
  const [entry, setEntry] = useState("");
  const [negative, setNegative] = useState(false);
  const [asOf, setAsOf] = useState(today);
  const [intentKey, setIntentKey] = useState(newIdempotencyKey);
  const dateId = useId();
  const signId = useId();

  const minor = entry === "" ? 0n : entryToMinor(entry, currency);
  const signed = negative ? -minor : minor;
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(asOf) && asOf <= today && asOf >= "2000-01-01";

  const save = useMutation({
    ...SEND_NOW,
    mutationKey: ["personal", "declare-form"],
    mutationFn: () => submit({ balanceMinor: toApiMinor(signed), asOfDate: asOf, idempotencyKey: intentKey }),
    onSuccess: onSaved,
  });
  const edit = (apply: () => void) => { apply(); setIntentKey(newIdempotencyKey()); save.reset(); };
  const canSave = entry !== "" && withinEntryLimit(signed) && validDate && !save.isPending;

  const fields = (
    <>
      <div className="ps-amount">
        <output aria-live="polite" aria-label="Montant saisi">{formatPersonalMoney(signed, currency)}</output>
      </div>
      <Keypad value={entry} currency={currency} onChange={(v) => edit(() => setEntry(v))} />
      <label className="ps-choice" htmlFor={signId}>
        <input id={signId} type="checkbox" checked={negative} onChange={(e) => edit(() => setNegative(e.target.checked))} />
        <span className="ps-body">Solde négatif (découvert)</span>
      </label>
      <div className="ps-select-row">
        <label htmlFor={dateId} className="ps-muted">Au soir du</label>
        <input id={dateId} type="date" value={asOf} min="2000-01-01" max={today} onChange={(e) => edit(() => setAsOf(e.target.value))} />
      </div>
      {!validDate ? <p className="ps-support" role="alert">Choisissez une date entre le 1er janvier 2000 et aujourd&apos;hui.</p> : null}
    </>
  );
  const error = save.isError ? <ErrorBanner error={save.error} onRetry={() => save.mutate()} /> : null;
  const saveButton = (label: string) => (
    <button aria-busy={save.isPending} type="button" className="ps-button" disabled={!canSave} onClick={() => save.mutate()}>
      {save.isPending ? "Enregistrement…" : label}
    </button>
  );
  return { fields, error, saveButton, pending: save.isPending, typedMinor: signed, asOf, today };
}
