"use client";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useState } from "react";
import { AnimatedMoney } from "@/components/personal/AnimatedMoney";
import { Carousel } from "@/components/personal/Carousel";
import { Photo } from "@/components/personal/Photo";
import { EmptyState, ErrorBanner, Loading, Skeleton } from "@/components/personal/States";
import { useSession } from "@/features/session/useSession";
import {
  useBalances, useFiguresSettling, useOperations, usePendingOperations, usePersonalAnalytics, usePersonalOverview, useTransfersFor,
  type AccountBalance, type CurrencyTotal, type Operation,
} from "../data";
import type { Minor } from "@/lib/formatting/money";
import { direction, formatPersonalMoney } from "../money";
import { todayInLome } from "../onboarding";
import { accountType, byWalletOrder, currencyLabel, greeting, monthToDate, shortDate } from "../present";
import { useOpenSpace } from "../space";
import { AddAccountSheet } from "../parts/AddAccountSheet";
import { DeclareSheet } from "../parts/DeclareSheet";
import { OperationRow } from "../parts/OperationRow";
import { TransferDetailsNotice } from "../parts/TransferDetailsNotice";
import { PocketGlyph } from "../parts/Pocket";

/**
 * Accueil (F-Home, lot P3.2): greeting, estimated balance, pockets, the month, « À la une », recent operations.
 * Every figure is a backend value: the estimate and totals from /balances, the month from /personal-overview, the
 * stories from /personal-analytics. Nothing is added, subtracted or converted here.
 */
export function Home() {
  const space = useOpenSpace();
  const session = useSession();
  const balances = useBalances();
  const today = todayInLome();
  const month = monthToDate(today);
  const [adding, setAdding] = useState(false);
  const [declaring, setDeclaring] = useState<AccountBalance | null>(null);
  const firstName = session.data?.user?.firstName;

  return (
    <div className="ps-stack" data-gap="24">
      <header>
        <p className="ps-label">Personnel</p>
        <h1 className="ps-title">{greeting()}{firstName ? ` ${firstName}` : ""}</h1>
      </header>

      {balances.isPending ? (
        <Loading what="de vos comptes"><Skeleton shape="label" /><Skeleton shape="figure" /><Skeleton shape="pockets" /></Loading>
      ) : balances.isError ? (
        <ErrorBanner error={balances.error} onRetry={() => void balances.refetch()} />
      ) : (
        <>
          <Hero currency={space.defaultCurrency} totals={balances.data.totals ?? []} />
          <Pockets accounts={[...(balances.data.accounts ?? [])].sort(byWalletOrder)} onAdd={() => setAdding(true)} />
        </>
      )}

      <MonthCard period={month} currency={space.defaultCurrency} />
      <Stories period={month} currency={space.defaultCurrency} accounts={balances.data?.accounts ?? []} onRecount={setDeclaring} />
      <Recent />

      <AddAccountSheet open={adding} onClose={() => setAdding(false)} />
      {declaring ? <DeclareSheet account={declaring} open onClose={() => setDeclaring(null)} /> : null}
    </div>
  );
}

function Hero({ currency, totals }: { currency: string; totals: CurrencyTotal[] }) {
  const settling = useFiguresSettling();
  const pending = usePendingOperations();
  const main = totals.find((t) => t.currency === currency);
  const others = totals.filter((t) => t.currency !== currency).map((t) => currencyLabel(t.currency ?? ""));
  const known = main && (main.accountsWithEstimate ?? 0) > 0;
  return (
    <section aria-labelledby="ps-hero" className="ps-hero">
      <p id="ps-hero" className="ps-label">Solde estimé · {currencyLabel(currency)}</p>
      {known ? <AnimatedMoney amountMinor={main.estimatedBalanceMinor ?? 0} currency={currency} className="ps-display" /> : <p className="ps-heading">Aucun solde déclaré</p>}
      <p className="ps-support" aria-live="polite">
        {settling ? "Mise à jour…" : `Déclaré + opérations depuis${others.length ? ` · ${others.join(", ")} à part` : ""}`}
      </p>
      {main && (main.accountsWithoutBalance ?? 0) > 0 ? (
        <p className="ps-caption ps-muted">{main.accountsWithoutBalance} compte(s) sans solde déclaré, non compté(s) : KORAYA n&apos;invente aucun solde.</p>
      ) : null}
      {pending.length > 0 ? (
        <ul className="ps-card ps-rows" aria-label="Enregistrements en cours">
          {pending.map((op) => (
            <li key={op.idempotencyKey} className="ps-pending ps-row">
              <span>{op.description} · en cours</span>
              <span>{formatPersonalMoney(op.amountMinor, op.currency, { signed: true })}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Pockets({ accounts, onAdd }: { accounts: AccountBalance[]; onAdd: () => void }) {
  const items = accounts.map((a) => {
    const type = accountType(a.sourceType);
    const estimated = a.basis === "DECLARED_PLUS_FLOWS" && a.estimatedBalanceMinor != null;
    return {
      key: a.accountId!,
      node: (
        <Link href={`/app/personnel/comptes/${a.accountId}`} className="ps-pocket-card" data-module={type.module}>
          <span className="ps-pocket-head"><PocketGlyph module={type.module} />{type.label !== a.accountName ? <span className="ps-caption">{type.label}</span> : null}</span>
          <span className="ps-pocket-name">{a.accountName}</span>
          {estimated ? (
            <span className="ps-pocket-figure">{formatPersonalMoney(a.estimatedBalanceMinor!, a.currency ?? "XOF")}<span className="ps-caption"> estimé</span></span>
          ) : (
            <span className="ps-pocket-figure ps-pocket-empty">Déclarer un solde<span className="ps-caption"> aucun solde, des flux</span></span>
          )}
        </Link>
      ),
    };
  });
  items.push({
    key: "add",
    node: (
      <button type="button" className="ps-pocket-card ps-pocket-add" onClick={onAdd}>
        <Plus aria-hidden size={24} />
        <span className="ps-pocket-name">Ajouter un compte</span>
      </button>
    ),
  });
  return (
    <section aria-label="Vos comptes">
      <Carousel label="Vos comptes" items={items} dots={items.length > 4} />
    </section>
  );
}

export function MonthCard({ period, currency }: { period: { from: string; to: string; label: string }; currency: string }) {
  const overview = usePersonalOverview(period);
  if (overview.isPending) return <Skeleton shape="month" />;
  if (overview.isError) return <ErrorBanner error={overview.error} onRetry={() => void overview.refetch()} />;
  const flows = overview.data.byCurrency ?? [];
  const main = flows.find((f) => f.currency === currency);
  const others = flows.filter((f) => f.currency !== currency);
  return (
    <section className="ps-month" aria-labelledby="ps-month-title">
      <p className="ps-label">{period.label}</p>
      {main ? (
        <>
          <h2 id="ps-month-title" className="ps-heading ps-month-sentence">
            {direction(main.netMinor ?? 0) !== "out" ? (
              <>Vous avez gardé <strong>{formatPersonalMoney(main.netMinor ?? 0, currency)}</strong> ce mois-ci.</>
            ) : (
              <>Ce mois-ci, vos sorties dépassent vos entrées : <strong>{formatPersonalMoney(main.netMinor ?? 0, currency, { signed: true })}</strong>.</>
            )}
          </h2>
          <dl className="ps-rows">
            <FlowRow label="Entrées" minor={main.incomeMinor ?? 0} currency={currency} direction="in" />
            <FlowRow label="Dépenses" minor={main.expensesMinor ?? 0} currency={currency} direction="out" />
            {direction(main.transferFeesMinor ?? 0) === "in" ? <FlowRow label="Frais de virement" minor={main.transferFeesMinor!} currency={currency} direction="out" /> : null}
          </dl>
        </>
      ) : (
        <h2 id="ps-month-title" className="ps-heading">Aucune opération ce mois-ci.</h2>
      )}
      {others.map((f) => (
        <p key={f.currency} className="ps-caption">
          {currencyLabel(f.currency ?? "")} à part : entrées {formatPersonalMoney(f.incomeMinor ?? 0, f.currency ?? "")}, dépenses {formatPersonalMoney(f.expensesMinor ?? 0, f.currency ?? "")}
        </p>
      ))}
    </section>
  );
}

/** One line of the month: the backend's amount, shown with the sign of its direction (display only, no arithmetic). */
function FlowRow({ label, minor, currency, direction }: { label: string; minor: Minor; currency: string; direction: "in" | "out" }) {
  const text = formatPersonalMoney(minor, currency);
  return (
    <div className="ps-row">
      <dt>{label}</dt>
      <dd className={direction === "in" ? "ps-income" : undefined}>{direction === "in" ? `+ ${text}` : `− ${text}`}</dd>
    </div>
  );
}

function Stories({ period, currency, accounts, onRecount }: {
  period: { from: string; to: string };
  currency: string;
  accounts: AccountBalance[];
  onRecount: (a: AccountBalance) => void;
}) {
  const analytics = usePersonalAnalytics(period);
  const cats = analytics.data?.byCurrency?.find((c) => c.currency === currency)?.byCategory ?? [];
  const out = (name: string) => cats.find((c) => c.direction === "OUT" && c.categoryName === name && (c.operations ?? 0) > 0);
  const family = out("Famille et solidarité");
  const transport = out("Transport");
  const cash = accounts.find((a) => a.sourceType === "CASH");
  const items: { key: string; node: React.ReactNode }[] = [];
  if (family) items.push({ key: "famille", node: (
    <Story photo="famille-et-solidarite" kicker="Famille et solidarité" title={`${formatPersonalMoney(family.amountMinor ?? 0, currency)} ce mois-ci`}
      text={`${family.operations} envoi(s) ou aide(s) à vos proches.`} action={<Link href="/app/personnel/analyse" className="ps-story-link">Voir l&apos;analyse</Link>} />
  ) });
  if (cash) items.push({ key: "especes", node: (
    <Story photo="recompter-vos-especes" kicker="Vos espèces"
      title={cash.declaredAsOf ? `Dernier comptage le ${shortDate(cash.declaredAsOf)}` : "Pas encore compté"}
      text="Comptez vos billets : l'estimation repartira de ce que vous avez vraiment."
      action={<button type="button" className="ps-story-link" onClick={() => onRecount(cash)}>Recompter</button>} />
  ) });
  if (transport) items.push({ key: "trajets", node: (
    <Story photo="trajets" kicker="Vos trajets" title={`${transport.operations} trajet(s), ${formatPersonalMoney(transport.amountMinor ?? 0, currency)}`}
      text="Zémidjan, taxi-moto, bus : vos déplacements du mois." action={<Link href="/app/personnel/analyse" className="ps-story-link">Voir l&apos;analyse</Link>} />
  ) });
  // While the month loads, the section keeps its place: inserted later above « Récemment », it pushed the page down (CLS, P3.7).
  if (analytics.isPending) {
    return (
      <section aria-labelledby="ps-stories">
        <h2 id="ps-stories" className="ps-heading ps-section-title">À la une</h2>
        <Skeleton shape="story" />
      </section>
    );
  }
  if (analytics.isError || items.length === 0) return null;
  return (
    <section aria-labelledby="ps-stories">
      <h2 id="ps-stories" className="ps-heading ps-section-title">À la une</h2>
      <Carousel label="À la une" items={items} dots={items.length > 1} />
    </section>
  );
}

function Story({ photo, kicker, title, text, action }: {
  photo: "famille-et-solidarite" | "recompter-vos-especes" | "trajets"; kicker: string; title: string; text: string; action: React.ReactNode;
}) {
  return (
    <article className="ps-story">
      <Photo name={photo} decorative className="ps-story-photo" sizes="(min-width: 900px) 380px, 80vw" />
      <div className="ps-story-body">
        <p className="ps-kicker">{kicker}</p>
        <h3 className="ps-story-title">{title}</h3>
        <p className="ps-support">{text}</p>
        {action}
      </div>
    </article>
  );
}

/** The three latest operations; both legs of a transfer show as one line (its outgoing leg). */
function Recent() {
  const ops = useOperations({ size: 8 });
  const transfers = useTransfersFor(ops.data?.items);
  if (ops.isPending) return <Skeleton shape="block" />;
  if (ops.isError) return <ErrorBanner error={ops.error} onRetry={() => void ops.refetch()} />;
  const rows = collapseTransferLegs(ops.data.items ?? [], transfers.known).slice(0, 3);
  return (
    <section aria-labelledby="ps-recent">
      <h2 id="ps-recent" className="ps-heading ps-section-title">Récemment</h2>
      <TransferDetailsNotice lookup={transfers} rows={rows} />
      {rows.length === 0 ? (
        // First day (P2 states board): the space is open, an account exists, nothing is noted yet.
        <EmptyState title="Votre première opération apparaîtra ici" text="Touchez + pour noter une dépense, une entrée ou un virement entre vos comptes. Elle compte dès qu'elle est enregistrée." />
      ) : (
        <ul className="ps-card ps-rows ps-ops">
          {rows.map((op) => <OperationRow key={op.id} op={op} transfer={op.transferId ? transfers.detail(op.transferId) : undefined} withAccount />)}
        </ul>
      )}
      <Link href="/app/personnel/historique" className="ps-story-link">Tout l&apos;historique</Link>
    </section>
  );
}

/** Keeps one line per transfer: the incoming leg is dropped when the outgoing one is in the list. */
export function collapseTransferLegs(ops: readonly Operation[], transfers: Map<string, { outgoing?: { id?: string } }> | undefined): Operation[] {
  const ids = new Set(ops.map((o) => o.id));
  return ops.filter((o) => {
    if (!o.transferId) return true;
    const out = transfers?.get(o.transferId)?.outgoing?.id;
    return !(out && out !== o.id && ids.has(out));
  });
}
