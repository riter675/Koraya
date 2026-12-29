"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { BottomSheet } from "@/components/personal/BottomSheet";
import { usePersonalToast } from "@/components/personal/PersonalToast";
import { ErrorBanner } from "@/components/personal/States";
import { isApiError } from "@/lib/errors/api-error";
import { ACCOUNT_KINDS, OTHER_CURRENCIES, addAccount, type AccountKind } from "../onboarding";
import { useOpenSpace } from "../space";
import { PocketGlyph } from "./Pocket";
import type { Module } from "../present";
import { SEND_NOW } from "../data";

const MAX_NAME = 120;

/** Comptes › Ajouter: one more account (a second mobile money, a savings account…). */
export function AddAccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Ajouter un compte" detent="large">
      {open ? <AddAccountBody onDone={onClose} /> : null}
    </BottomSheet>
  );
}

function AddAccountBody({ onDone }: { onDone: () => void }) {
  const space = useOpenSpace();
  const client = useQueryClient();
  const notify = usePersonalToast();
  const [kind, setKind] = useState<AccountKind>("momo");
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState(space.defaultCurrency);
  const nameId = useId();
  const curId = useId();
  const currencies = [space.defaultCurrency, ...OTHER_CURRENCIES.filter((c) => c !== space.defaultCurrency)];
  const trimmed = name.trim();

  const create = useMutation({
    ...SEND_NOW,
    mutationKey: ["personal", "add-account"],
    mutationFn: () => addAccount(space.id, { kind, name: trimmed, currency }),
    onSuccess: (account) => {
      notify({ text: `Compte ajouté : ${account.name}` });
      onDone();
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["personal", space.id] }),
  });
  const duplicate = isApiError(create.error) && create.error.code === "DUPLICATE_NAME";

  return (
    <form className="ps-stack" data-gap="16" onSubmit={(e) => { e.preventDefault(); if (trimmed) create.mutate(); }}>
      <fieldset className="ps-modules" disabled={create.isPending}>
        <legend className="ps-label">Type de compte</legend>
        {ACCOUNT_KINDS.map((k) => (
          <label key={k.kind} className="ps-module">
            <PocketGlyph module={k.module as Module} />
            <span className="ps-module-text"><span>{k.label === "Autre devise" ? "Autre" : k.label}</span></span>
            <input type="radio" name="ps-kind" aria-label={k.label === "Autre devise" ? "Autre" : k.label} checked={kind === k.kind} onChange={() => setKind(k.kind)} />
          </label>
        ))}
      </fieldset>
      <div className="ps-field">
        <label htmlFor={nameId} className="ps-label">Nom du compte</label>
        <input
          id={nameId} className="ps-input" value={name} maxLength={MAX_NAME} required autoComplete="off"
          placeholder={kind === "momo" ? "Flooz, T-Money…" : kind === "bank" ? "Compte épargne…" : "Nom"}
          aria-invalid={duplicate || undefined} aria-describedby={duplicate ? `${nameId}-dup` : undefined}
          onChange={(e) => { setName(e.target.value); create.reset(); }}
        />
        {duplicate ? <p id={`${nameId}-dup`} className="ps-support" role="alert">Un compte actif de ce type porte déjà ce nom : choisissez-en un autre.</p> : null}
      </div>
      <div className="ps-select-row">
        <label htmlFor={curId} className="ps-muted">Devise</label>
        <select id={curId} value={currency} onChange={(e) => setCurrency(e.target.value)} disabled={create.isPending}>
          {currencies.map((c) => <option key={c} value={c}>{c === "XOF" || c === "XAF" ? `FCFA (${c})` : c}</option>)}
        </select>
      </div>
      {create.isError && !duplicate ? <ErrorBanner error={create.error} onRetry={() => create.mutate()} /> : null}
      <button aria-busy={create.isPending} type="submit" className="ps-button" disabled={!trimmed || create.isPending}>
        {create.isPending ? "Ajout…" : "Ajouter ce compte"}
      </button>
    </form>
  );
}
