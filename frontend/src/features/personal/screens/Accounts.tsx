"use client";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { plural } from "@/lib/formatting/plural";
import { EmptyState, ErrorBanner, Loading, Skeleton } from "@/components/personal/States";
import { useBalances, type AccountBalance } from "../data";
import { formatPersonalMoney } from "../money";
import { TYPE_ORDER, accountType, byWalletOrder, currencyLabel, shortDate } from "../present";
import { AddAccountSheet } from "../parts/AddAccountSheet";
import { AccountsBar } from "../parts/AccountsBar";
import { PocketGlyph } from "../parts/Pocket";
import { useOpenSpace } from "../space";

/**
 * Comptes: one total per currency as the backend gives it (never converted), then the accounts
 * by kind. Each account opens its page.
 */
export function Accounts() {
  const { defaultCurrency } = useOpenSpace();
  const balances = useBalances();
  // The main currency first, in the dark band; every other one below, apart.
  const totals = [...(balances.data?.totals ?? [])].sort((a, b) => Number(b.currency === defaultCurrency) - Number(a.currency === defaultCurrency));
  const accounts = [...(balances.data?.accounts ?? [])].sort(byWalletOrder);
  const [adding, setAdding] = useState(false);
  return (
    <div className="ps-stack" data-gap="24">
      <header className="ps-page-head">
        <h1 className="ps-title">Comptes</h1>
        <button type="button" className="ps-button" data-variant="quiet" data-size="small" onClick={() => setAdding(true)}>
          <Plus aria-hidden size={18} />Ajouter
        </button>
      </header>
      {balances.isPending ? (
        <Loading what="de vos comptes"><Skeleton shape="block" /><Skeleton shape="block" /></Loading>
      ) : balances.isError ? (
        <ErrorBanner error={balances.error} onRetry={() => void balances.refetch()} />
      ) : (
        <>
          <section aria-label="Totaux par devise" className="ps-totals">
            {totals.map((t, i) => {
              const n = t.accountsWithEstimate ?? 0;
              return (
                <div key={t.currency} className={`ps-total ${i === 0 ? "ps-onhero ps-band" : "ps-note"}`}>
                  <p className="ps-label">{currencyLabel(t.currency ?? "")} · {n > 0 ? `${plural(n, "compte estimé", "comptes estimés")}` : `${plural(t.accountsWithoutBalance ?? 0, "compte", "comptes")}`}</p>
                  {n > 0 ? <p className="ps-figure">{formatPersonalMoney(t.estimatedBalanceMinor ?? 0, t.currency ?? "XOF")}</p> : <p className="ps-heading">Aucun solde déclaré</p>}
                  {n > 0 ? <AccountsBar accounts={accounts} total={t} /> : null}
                  {n > 0 && (t.accountsWithoutBalance ?? 0) > 0 ? <p className="ps-caption ps-muted">+ {plural(t.accountsWithoutBalance ?? 0, "compte sans solde déclaré, non compté", "comptes sans solde déclaré, non comptés")}</p> : null}
                </div>
              );
            })}
          </section>
          <Wallet accounts={accounts} onAdd={() => setAdding(true)} />
          <div className="ps-note">
            <p className="ps-label">Pourquoi un total estimé ?</p>
            <p className="ps-support">KORAYA part des soldes que vous avez déclarés et y ajoute vos opérations. Ce n&apos;est pas un relevé vérifié.</p>
          </div>
          {(balances.data.archivedAccountsLeftOut ?? 0) > 0 ? (
            <p className="ps-caption ps-muted">{plural(balances.data.archivedAccountsLeftOut ?? 0, "compte archivé", "comptes archivés")}, hors des totaux.</p>
          ) : null}
        </>
      )}
      <AddAccountSheet open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

function Wallet({ accounts, onAdd }: { accounts: AccountBalance[]; onAdd: () => void }) {
  const groups = [...TYPE_ORDER, "OTHER"].map((type) => ({
    type,
    rows: accounts.filter((a) => (TYPE_ORDER.includes(a.sourceType ?? "") ? a.sourceType === type : type === "OTHER")),
  })).filter((g) => g.rows.length > 0);
  if (groups.length === 0) return (
    <EmptyState title="Aucun compte actif" text="Ajoutez vos espèces, un compte mobile money ou un compte bancaire pour commencer."
      action={<button type="button" className="ps-button" onClick={onAdd}>Ajouter un compte</button>} />
  );
  return (
    <div className="ps-stack" data-gap="20">
      {groups.map((g) => {
        const type = accountType(g.type);
        return (
          <section key={g.type} aria-labelledby={`ps-wallet-${g.type}`} className="ps-wallet ps-ledger" data-module={type.module}>
            <h2 id={`ps-wallet-${g.type}`} className="ps-label ps-wallet-head"><PocketGlyph module={type.module} />{type.label}</h2>
            <ul className="ps-card ps-rows">
              {g.rows.map((a) => {
                const estimated = a.basis === "DECLARED_PLUS_FLOWS" && a.estimatedBalanceMinor != null;
                return (
                  <li key={a.accountId}>
                    <Link href={`/app/personnel/comptes/${a.accountId}`} className="ps-account-row">
                      <span className="ps-op-text">
                        <span className="ps-op-title">{a.accountName}</span>
                        <span className="ps-caption ps-muted">{type.label} · {currencyLabel(a.currency ?? "")}</span>
                      </span>
                      <span className="ps-op-amount">
                        {estimated ? formatPersonalMoney(a.estimatedBalanceMinor!, a.currency ?? "XOF") : "—"}
                        <span className="ps-caption ps-muted">{estimated ? "estimé" : "non déclaré"}</span>
                      </span>
                      {estimated && a.declaredAsOf ? (
                        <span className="ps-account-declared">
                          {formatPersonalMoney(a.declaredBalanceMinor ?? 0, a.currency ?? "XOF")}
                          <span className="ps-caption"> déclaré le {shortDate(a.declaredAsOf)}</span>
                        </span>
                      ) : null}
                      <ChevronRight aria-hidden size={18} className="ps-muted" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
