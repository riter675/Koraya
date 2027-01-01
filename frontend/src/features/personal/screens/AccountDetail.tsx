"use client";
import Link from "next/link";
import { ChevronLeft, ShieldAlert, Wallet } from "lucide-react";
import { plural } from "@/lib/formatting/plural";
import { useIndicator } from "@/lib/useIndicator";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { usePersonalToast } from "@/components/personal/PersonalToast";
import { EmptyState, ErrorBanner, Loading, Skeleton } from "@/components/personal/States";
import { useBalances, useDeclarations, useOperations, useTransfersFor, useWithdrawDeclaration, type AccountBalance, type Declaration } from "../data";
import { formatPersonalMoney } from "../money";
import { todayInLome } from "../onboarding";
import { accountType, currencyLabel, dayHeading, groupByDay, shortDate } from "../present";
import { DeclareSheet } from "../parts/DeclareSheet";
import { OperationRow } from "../parts/OperationRow";
import { TransferDetailsNotice } from "../parts/TransferDetailsNotice";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Compte (F-Account, lot P3.2): the backend's estimate, the card that explains it (declaration + flows since = estimate,
 * three values the backend returns, none computed here), then its operations and declarations. The account id comes
 * from the URL and is authorized by the backend; an unknown or archived account shows a plain « introuvable ».
 */
export function AccountDetail({ accountId }: { accountId: string }) {
  const balances = useBalances();
  const [declaring, setDeclaring] = useState(false);
  if (!UUID.test(accountId)) return <NotFound />;
  if (balances.isPending) return <Loading what="du compte"><Skeleton shape="label" /><Skeleton shape="figure" /><Skeleton shape="block" /></Loading>;
  if (balances.isError) return <ErrorBanner error={balances.error} onRetry={() => void balances.refetch()} />;
  const account = balances.data.accounts?.find((a) => a.accountId === accountId);
  if (!account) return <NotFound />;
  const currency = account.currency ?? "XOF";
  const type = accountType(account.sourceType);
  const estimated = account.basis === "DECLARED_PLUS_FLOWS" && account.estimatedBalanceMinor != null;

  return (
    <div className="ps-stack ps-two" data-gap="24">
      <Link href="/app/personnel/comptes" className="ps-back"><ChevronLeft aria-hidden size={20} />Comptes</Link>
      <div className="ps-stack" data-gap="24">
      <header className="ps-account-head ps-onhero ps-band" data-module={type.module}>
        <p className="ps-badge"><ShieldAlert aria-hidden size={16} />Estimé, pas un relevé vérifié</p>
        <h1 className="ps-title">{account.accountName}</h1>
        <p className="ps-support">{type.label} · {currencyLabel(currency)}</p>
        {estimated ? <p className="ps-display">{formatPersonalMoney(account.estimatedBalanceMinor!, currency)}</p> : <p className="ps-heading">Aucun solde déclaré</p>}
      </header>

      <section className="ps-card ps-calc" aria-label="Comment ce solde est estimé">
        {estimated ? (
          <dl className="ps-rows">
            <div className="ps-row"><dt>Déclaré le {shortDate(account.declaredAsOf!)}</dt><dd>{formatPersonalMoney(account.declaredBalanceMinor ?? 0, currency)}</dd></div>
            <div className="ps-row"><dt>{plural(account.operationsSince ?? 0, "opération", "opérations")} depuis</dt><dd>{formatPersonalMoney(account.flowsSinceMinor ?? 0, currency, { signed: true })}</dd></div>
            <div className="ps-row ps-calc-total"><dt>= estimé</dt><dd>{formatPersonalMoney(account.estimatedBalanceMinor!, currency)}</dd></div>
          </dl>
        ) : (
          <p className="ps-support">Sans solde déclaré, KORAYA montre les flux de ce compte mais n&apos;invente aucun solde.</p>
        )}
      </section>

      <div className="ps-actions">
        <button type="button" className="ps-button" onClick={() => setDeclaring(true)}><Wallet aria-hidden size={20} />Déclarer un solde</button>
      </div>
      </div>

      <AccountTabs account={account} />
      <DeclareSheet account={account} open={declaring} onClose={() => setDeclaring(false)} />
    </div>
  );
}

function NotFound() {
  return (
    <EmptyState
      title="Compte introuvable"
      level={1}
      text="Ce compte n'existe pas, a été archivé, ou n'est pas dans votre espace."
      action={<Link href="/app/personnel/comptes" className="ps-button" data-variant="quiet">Voir mes comptes</Link>}
    />
  );
}

function AccountTabs({ account }: { account: AccountBalance }) {
  const declarations = useDeclarations(account.accountId!);
  const [tab, setTab] = useState<"ops" | "decl">("ops");
  const base = useId();
  const refs = { ops: useRef<HTMLButtonElement>(null), decl: useRef<HTMLButtonElement>(null) };
  const bar = useIndicator<HTMLDivElement>(`${tab}-${declarations.data?.length ?? ""}`, "[aria-selected='true']");
  const count = declarations.data?.length;
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const next = tab === "ops" ? "decl" : "ops";
    setTab(next);
    refs[next].current?.focus();
  };
  const tabButton = (id: "ops" | "decl", label: string) => (
    <button
      ref={refs[id]} type="button" role="tab" id={`${base}-${id}`} aria-controls={`${base}-${id}-panel`}
      aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} className="ps-tab-btn" onClick={() => setTab(id)}
    >
      {label}
    </button>
  );
  return (
    <section>
      <div ref={bar} role="tablist" aria-label="Contenu du compte" className="ps-tabs" onKeyDown={onKey}>
        {tabButton("ops", "Opérations")}
        {tabButton("decl", count === undefined ? "Déclarations" : `Déclarations (${count})`)}
      </div>
      <div role="tabpanel" id={`${base}-${tab}-panel`} aria-labelledby={`${base}-${tab}`} tabIndex={0} className="ps-tabpanel">
        {tab === "ops" ? <AccountOperations accountId={account.accountId!} /> : <Declarations query={declarations} currency={account.currency ?? "XOF"} />}
      </div>
    </section>
  );
}

function AccountOperations({ accountId }: { accountId: string }) {
  const ops = useOperations({ accountId, size: 100 });
  const transfers = useTransfersFor(ops.data?.items);
  const today = todayInLome();
  if (ops.isPending) return <Skeleton shape="block" />;
  if (ops.isError) return <ErrorBanner error={ops.error} onRetry={() => void ops.refetch()} />;
  const items = ops.data.items ?? [];
  if (items.length === 0) return <p className="ps-support">Aucune opération sur ce compte pour l&apos;instant.</p>;
  return (
    <div className="ps-stack" data-gap="16">
      <TransferDetailsNotice lookup={transfers} rows={items} />
      {groupByDay(items).map((g) => (
        <section key={g.day} className="ps-day-group" aria-label={dayHeading(g.day, today)}>
          <h3 className="ps-label ps-day">{dayHeading(g.day, today)}</h3>
          <ul className="ps-card ps-rows ps-ops">
            {g.rows.map((op) => <OperationRow key={op.id} op={op} transfer={op.transferId ? transfers.detail(op.transferId) : undefined} withAccount={false} />)}
          </ul>
        </section>
      ))}
      {(ops.data.totalItems ?? 0) > items.length ? <p className="ps-caption ps-muted">Les {items.length} plus récentes.</p> : null}
      <Link href={`/app/personnel/historique?compte=${accountId}`} className="ps-story-link">Rechercher dans l&apos;historique de ce compte</Link>
    </div>
  );
}

function Declarations({ query, currency }: { query: ReturnType<typeof useDeclarations>; currency: string }) {
  if (query.isPending) return <Skeleton shape="block" />;
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data.length === 0) return <p className="ps-support">Aucune déclaration : déclarez un solde pour démarrer une estimation.</p>;
  return (
    <ul className="ps-card ps-rows">
      {query.data.map((d) => <DeclarationRow key={d.id} d={d} currency={currency} />)}
    </ul>
  );
}

/** Withdrawing is definitive (no restore on the backend): it is asked for, then confirmed, never one tap. */
function DeclarationRow({ d, currency }: { d: Declaration; currency: string }) {
  const withdraw = useWithdrawDeclaration();
  const notify = usePersonalToast();
  const [confirming, setConfirming] = useState(false);
  const amount = formatPersonalMoney(d.balanceMinor ?? 0, d.currency ?? currency);
  return (
    <li className="ps-decl" data-status={d.withdrawn ? "withdrawn" : undefined}>
      <div className="ps-row">
        <span className="ps-op-text">
          <span className="ps-op-title">Au soir du {shortDate(d.asOfDate!)}</span>
          <span className="ps-caption ps-muted">
            {d.withdrawn ? `Retirée${d.withdrawnAt ? ` le ${shortDate(d.withdrawnAt.slice(0, 10))}` : ""}` : `Déclarée le ${shortDate((d.declaredAt ?? "").slice(0, 10) || d.asOfDate!)}`}
          </span>
        </span>
        <span className="ps-op-amount">{d.withdrawn ? <s>{amount}</s> : amount}</span>
      </div>
      {!d.withdrawn && !confirming ? (
        <button type="button" className="ps-link-button" onClick={() => setConfirming(true)}>Retirer cette déclaration</button>
      ) : null}
      {confirming ? (
        <div className="ps-confirm" role="group" aria-label="Confirmer le retrait">
          <p className="ps-support">
            Retirer la déclaration du {shortDate(d.asOfDate!)} ? L&apos;estimation repartira de la déclaration précédente, ou
            d&apos;aucune. Le retrait est définitif ; la déclaration reste visible, marquée retirée.
          </p>
          {withdraw.isError ? <ErrorBanner error={withdraw.error} /> : null}
          <div className="ps-actions">
            <button type="button" className="ps-button" data-tone="danger" disabled={withdraw.isPending} aria-busy={withdraw.isPending}
              onClick={() => withdraw.mutate(d.id!, { onSuccess: () => { setConfirming(false); notify({ text: "Déclaration retirée" }); } })}>
              {withdraw.isPending ? "Retrait…" : "Retirer définitivement"}
            </button>
            <button type="button" className="ps-button" data-variant="quiet" disabled={withdraw.isPending} onClick={() => { setConfirming(false); withdraw.reset(); }}>Garder</button>
          </div>
        </div>
      ) : null}
    </li>
  );
}
