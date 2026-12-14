"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ModularCubeMark } from "@/components/brand/ModularCubeMark";
import { CubeAssembly } from "@/components/personal/CubeAssembly";
import { Keypad } from "@/components/personal/Keypad";
import { Photo } from "@/components/personal/Photo";
import { usePersonalToast } from "@/components/personal/PersonalToast";
import { ErrorBanner } from "@/components/personal/States";
import { newIdempotencyKey } from "@/lib/api/client";
import { entryToMinor, formatPersonalMoney } from "../money";
import {
  ACCOUNT_KINDS, OTHER_CURRENCIES, declareBalance, ensureAccounts, modulesSentence, openSpace, todayInLome,
  type Account, type AccountKind, type Choice,
} from "../onboarding";
import type { PersonalSpace } from "../space";

/** Main currencies offered when opening the space. The backend accepts any ISO 4217 code. */
const MAIN_CURRENCIES = [
  { code: "XOF", label: "FCFA (XOF)" },
  { code: "XAF", label: "FCFA (XAF)" },
  { code: "EUR", label: "Euro (EUR)" },
  { code: "USD", label: "Dollar (USD)" },
] as const;

type Stage =
  | { name: "welcome" }
  | { name: "private" }
  | { name: "accounts" }
  | { name: "ready"; spaceId: string; accounts: Account[] }
  | { name: "declare"; spaceId: string; accounts: Account[]; index: number };

/**
 * Arrival (lot P3.1): welcome, privacy, account choice, then the cube assembles and the person may declare a balance
 * per account. Shown by the layout while there is no space or no active account; an interrupted arrival resumes at the
 * account choice. Nothing here computes money: the figures shown after saving are the backend's.
 */
export function Arrival({ space }: { space: PersonalSpace | null }) {
  const [stage, setStage] = useState<Stage>(space ? { name: "accounts" } : { name: "welcome" });
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  // Each new step moves focus to its title, so screen readers announce where the person is (not on first paint).
  const stepKey = stage.name === "declare" ? `declare-${stage.index}` : stage.name;
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    heading.current?.focus();
  }, [stepKey]);

  switch (stage.name) {
    case "welcome":
      return (
        <Screen step={1} actions={<button type="button" className="ps-button" onClick={() => setStage({ name: "private" })}>Commencer</button>}>
          <div className="ps-arrival-hero">
            <Photo name="commercante" priority decorative className="ps-arrival-photo" sizes="(min-width: 900px) 440px, calc(100vw - 40px)" />
            <span className="ps-brand-chip"><ModularCubeMark size={21} />KORAYA</span>
          </div>
          <p className="ps-voice">Akwaba.</p>
          <h1 ref={heading} tabIndex={-1}>Tout votre argent, enfin au même endroit.</h1>
          <p className="ps-support">Espèces, mobile money, banque : suivez ce qui entre, ce qui sort, et ce qu&apos;il vous reste.</p>
        </Screen>
      );
    case "private":
      return (
        <Screen step={2} actions={<button type="button" className="ps-button" onClick={() => setStage({ name: "accounts" })}>Continuer</button>}>
          <Photo name="a-vous-seul" decorative className="ps-arrival-photo" />
          <p className="ps-kicker">À vous seul</p>
          <h1 ref={heading} tabIndex={-1}>Un espace personnel que personne d&apos;autre ne voit.</h1>
          <p className="ps-support">
            Ni votre employeur, ni les membres de vos entreprises KORAYA. Il est séparé de KORAYA Entreprise et
            s&apos;efface si vous fermez votre compte.
          </p>
        </Screen>
      );
    case "accounts":
      return <AccountsStep space={space} heading={heading} onDone={(spaceId, accounts) => setStage({ name: "ready", spaceId, accounts })} />;
    case "ready":
      return <ReadyStep accounts={stage.accounts} heading={heading} onDeclare={() => setStage({ ...stage, name: "declare", index: 0 })} />;
    case "declare":
      return (
        <DeclareStep
          key={stage.accounts[stage.index]!.id}
          spaceId={stage.spaceId}
          account={stage.accounts[stage.index]!}
          position={{ index: stage.index, count: stage.accounts.length }}
          heading={heading}
          onNext={() => (stage.index + 1 < stage.accounts.length ? setStage({ ...stage, index: stage.index + 1 }) : null)}
        />
      );
  }
}

function Screen({ step, children, actions, className }: { step?: number; children: ReactNode; actions: ReactNode; className?: string }) {
  return (
    <div className="ps-arrival">
      <div className={`ps-arrival-body ${className ?? ""}`}>{children}</div>
      <div className="ps-arrival-actions">
        {step ? (
          <>
            <p className="sr-only">Étape {step} sur 3</p>
            <div className="ps-steps" aria-hidden>
              {[1, 2, 3].map((s) => <span key={s} aria-current={s === step ? "step" : undefined} />)}
            </div>
          </>
        ) : null}
        {actions}
      </div>
    </div>
  );
}

function Pocket({ module }: { module: string }) {
  return (
    <svg className="ps-pocket" data-module={module} viewBox="0 0 24 28" aria-hidden focusable="false">
      <polygon points="12,0 24,7 12,14 0,7" fill="currentColor" />
      <polygon points="0,7 12,14 12,28 0,21" fill="currentColor" fillOpacity=".55" />
      <polygon points="12,14 24,7 24,21 12,28" fill="currentColor" fillOpacity=".8" />
    </svg>
  );
}

/** Leaves the arrival: the layout asks the backend again and, now that accounts exist, shows the space. */
function useFinish() {
  const router = useRouter();
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ["personal"] });
    // Whatever URL the arrival was shown on, the space opens on its home, from the top.
    router.replace("/app/personnel", { scroll: true });
    router.refresh();
  };
}

function AccountsStep({ space, heading, onDone }: {
  space: PersonalSpace | null;
  heading: React.RefObject<HTMLHeadingElement | null>;
  onDone: (spaceId: string, accounts: Account[]) => void;
}) {
  const [checked, setChecked] = useState<ReadonlySet<AccountKind>>(new Set(["cash", "momo", "bank"]));
  const [main, setMain] = useState(space?.defaultCurrency ?? "XOF");
  const [other, setOther] = useState<string>("EUR");
  const mainId = useId();
  const otherId = useId();
  const otherChoices = OTHER_CURRENCIES.filter((c) => c !== main);
  const choices: Choice[] = ACCOUNT_KINDS.filter((k) => checked.has(k.kind)).map((k) => ({
    kind: k.kind,
    currency: k.kind === "other" ? (otherChoices.includes(other as never) ? other : otherChoices[0]!) : main,
  }));

  const open = useMutation({
    mutationKey: ["personal", "arrival", "open"],
    mutationFn: async () => {
      const spaceId = space?.id ?? (await openSpace(main)).id!;
      return { spaceId, accounts: await ensureAccounts(spaceId, choices) };
    },
    onSuccess: ({ spaceId, accounts }) => onDone(spaceId, accounts),
  });

  const toggle = (kind: AccountKind) => setChecked((prev) => {
    const next = new Set(prev);
    if (next.has(kind)) next.delete(kind); else next.add(kind);
    return next;
  });

  return (
    <Screen
      step={3}
      actions={
        <>
          {open.isError ? <ErrorBanner error={open.error} onRetry={() => open.mutate()} /> : null}
          {choices.length === 0 ? <p className="ps-support" id={`${mainId}-hint`}>Cochez au moins un compte.</p> : null}
          <button
            type="button"
            className="ps-button"
            disabled={choices.length === 0 || open.isPending}
            aria-describedby={choices.length === 0 ? `${mainId}-hint` : undefined}
            onClick={() => open.mutate()}
          >
            {open.isPending ? "Ouverture…" : space ? "Créer mes comptes" : "Ouvrir mon espace"}
          </button>
        </>
      }
    >
      <p className="ps-kicker">Vos comptes</p>
      <h1 ref={heading} tabIndex={-1}>Où est votre argent aujourd&apos;hui ?</h1>
      <p className="ps-support">Cochez ce que vous utilisez. Chaque compte devient un module de votre espace.</p>
      <fieldset className="ps-modules" disabled={open.isPending}>
        <legend className="sr-only">Vos comptes</legend>
        {ACCOUNT_KINDS.map((k) => (
          <label key={k.kind} className="ps-module">
            <Pocket module={k.module} />
            <span className="ps-module-text">
              <span>{k.label}</span>
              <span className="ps-caption ps-muted" id={`${mainId}-${k.kind}`}>{k.hint}</span>
            </span>
            <input
              type="checkbox" aria-label={k.label} aria-describedby={`${mainId}-${k.kind}`}
              checked={checked.has(k.kind)} onChange={() => toggle(k.kind)}
            />
          </label>
        ))}
      </fieldset>
      {checked.has("other") ? (
        <div className="ps-select-row">
          <label htmlFor={otherId} className="ps-muted">Autre devise</label>
          <select id={otherId} value={choices.find((c) => c.kind === "other")?.currency} onChange={(e) => setOther(e.target.value)} disabled={open.isPending}>
            {otherChoices.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      ) : null}
      <div className="ps-select-row">
        <label htmlFor={mainId} className="ps-muted">Devise principale</label>
        {space ? (
          // Once the space exists its currency is the backend's: shown, not editable here.
          <output id={mainId} className="ps-body">{MAIN_CURRENCIES.find((c) => c.code === main)?.label ?? main}</output>
        ) : (
          <select id={mainId} value={main} onChange={(e) => setMain(e.target.value)} disabled={open.isPending}>
            {MAIN_CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
          </select>
        )}
      </div>
    </Screen>
  );
}

function ReadyStep({ accounts, heading, onDeclare }: { accounts: Account[]; heading: React.RefObject<HTMLHeadingElement | null>; onDeclare: () => void }) {
  const finish = useFinish();
  return (
    <Screen
      className="ps-ready"
      actions={
        <>
          <button type="button" className="ps-button" onClick={onDeclare}>Déclarer mes soldes</button>
          <button type="button" className="ps-button" data-variant="quiet" onClick={finish}>Plus tard</button>
        </>
      }
    >
      <CubeAssembly />
      <p className="ps-voice" role="status">Votre espace est prêt.</p>
      <h1 ref={heading} tabIndex={-1}>{modulesSentence(accounts)}</h1>
      <p className="ps-support">
        Dernière étape facultative : dites combien vous avez sur chaque compte. Sans cela, KORAYA montre vos flux mais
        n&apos;invente aucun solde.
      </p>
    </Screen>
  );
}

function DeclareStep({ spaceId, account, position, heading, onNext }: {
  spaceId: string;
  account: Account;
  position: { index: number; count: number };
  heading: React.RefObject<HTMLHeadingElement | null>;
  onNext: () => null | void;
}) {
  const finish = useFinish();
  const notify = usePersonalToast();
  const currency = account.currency ?? "XOF";
  const today = todayInLome();
  const [entry, setEntry] = useState("");
  const [asOf, setAsOf] = useState(today);
  // One key per intent: kept while the amount and date stay the same, so a retry is recorded once.
  const [intentKey, setIntentKey] = useState(newIdempotencyKey);
  const dateId = useId();
  const last = position.index + 1 === position.count;
  const advance = () => (last ? finish() : onNext());

  const save = useMutation({
    mutationKey: ["personal", "arrival", "declare"],
    mutationFn: () => declareBalance(spaceId, {
      accountId: account.id!, balanceMinor: Number(entryToMinor(entry, currency)), asOfDate: asOf, idempotencyKey: intentKey,
    }),
    onSuccess: (declared) => {
      // The confirmation repeats the backend's recorded value, not what was typed.
      notify({ text: `Solde déclaré : ${formatPersonalMoney(declared.balanceMinor ?? 0, declared.currency ?? currency)}` });
      advance();
    },
  });
  const edit = (apply: () => void) => { apply(); setIntentKey(newIdempotencyKey()); save.reset(); };
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(asOf) && asOf <= today && asOf >= "2000-01-01";

  return (
    <Screen
      actions={
        <>
          {save.isError ? <ErrorBanner error={save.error} onRetry={() => save.mutate()} /> : null}
          <button type="button" className="ps-button" disabled={entry === "" || !validDate || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Enregistrement…" : "Enregistrer ce solde"}
          </button>
          <button type="button" className="ps-button" data-variant="quiet" disabled={save.isPending} onClick={advance}>
            {last ? "Terminer sans déclarer" : "Passer ce compte"}
          </button>
        </>
      }
    >
      <p className="ps-kicker">Compte {position.index + 1} sur {position.count}</p>
      <h1 ref={heading} tabIndex={-1}>{account.name}</h1>
      <p className="ps-voice">Combien avez-vous, en ce moment ?</p>
      <div className="ps-amount">
        <output aria-live="polite" aria-label="Montant saisi">
          {formatPersonalMoney(entry === "" ? 0 : entryToMinor(entry, currency), currency)}
        </output>
      </div>
      <Keypad value={entry} currency={currency} onChange={(v) => edit(() => setEntry(v))} />
      <div className="ps-select-row">
        <label htmlFor={dateId} className="ps-muted">Au soir du</label>
        <input id={dateId} type="date" value={asOf} min="2000-01-01" max={today} onChange={(e) => edit(() => setAsOf(e.target.value))} />
      </div>
      {!validDate ? <p className="ps-support" role="alert">Choisissez une date entre le 1er janvier 2000 et aujourd&apos;hui.</p> : null}
      <p className="ps-caption ps-muted">
        Les opérations datées après ce jour s&apos;ajouteront à ce solde. Vous pourrez le retirer ou en déclarer un autre plus tard.
      </p>
    </Screen>
  );
}
