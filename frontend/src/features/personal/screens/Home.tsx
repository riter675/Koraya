"use client";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { AnimatedMoney } from "@/components/personal/AnimatedMoney";
import { SplitBar } from "@/components/personal/SplitBar";
import { EmptyState, ErrorBanner, Loading, Skeleton } from "@/components/personal/States";
import { BottomSheet } from "@/components/personal/BottomSheet";
import { useSpaceFeatures } from "@/features/guidance/queries";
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
import { largest, monthTitle, share, shiftMonth } from "../analysis";
import { AddSheetBody } from "../parts/AddSheet";
import { AddAccountSheet } from "../parts/AddAccountSheet";
import { DeclareSheet } from "../parts/DeclareSheet";
import { OperationRow } from "../parts/OperationRow";
import { TransferDetailsNotice } from "../parts/TransferDetailsNotice";
import { AccountsBar } from "../parts/AccountsBar";

/**
 * Accueil: greeting, estimated balance, accounts, the month, recent operations, « À la une ».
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

  // The hour is the device's: the server renders the neutral greeting, so both sides agree whatever their clocks.
  const hello = useSyncExternalStore(noSubscription, greeting, () => "Bonjour");
  const accounts = [...(balances.data?.accounts ?? [])].sort(byWalletOrder);

  return (
    <div className="ps-home">
      <div className="ps-home-top ps-band">
        <header>
          <h1 className="ps-title">{hello}{firstName ? ` ${firstName}` : ""}</h1>
        </header>
        {balances.isPending ? <Loading what="de vos comptes"><Skeleton shape="label" /><Skeleton shape="figure" /></Loading> : null}
        {balances.data ? <Hero currency={space.defaultCurrency} totals={balances.data.totals ?? []} accounts={accounts} /> : null}
      </div>
      {balances.isPending ? <Skeleton shape="pockets" />
        : balances.isError ? <div className="ps-home-wide"><ErrorBanner error={balances.error} onRetry={() => void balances.refetch()} /></div>
          : <Pockets accounts={accounts} onAdd={() => setAdding(true)} />}

      <MonthCard period={month} currency={space.defaultCurrency} />
      <Recent />
      <Stories period={month} currency={space.defaultCurrency} accounts={balances.data?.accounts ?? []} onRecount={setDeclaring} />

      <AddAccountSheet open={adding} onClose={() => setAdding(false)} />
      {declaring ? <DeclareSheet account={declaring} open onClose={() => setDeclaring(null)} /> : null}
    </div>
  );
}

const noSubscription = () => () => {};

function Hero({ currency, totals, accounts }: { currency: string; totals: CurrencyTotal[]; accounts: AccountBalance[] }) {
  const settling = useFiguresSettling();
  const pending = usePendingOperations();
  const main = totals.find((t) => t.currency === currency);
  const others = totals.filter((t) => t.currency !== currency).map((t) => currencyLabel(t.currency ?? ""));
  const known = main && (main.accountsWithEstimate ?? 0) > 0;
  return (
    <section aria-labelledby="ps-hero" className="ps-hero ps-onhero">
      <p id="ps-hero" className="ps-label">Solde estimé · {currencyLabel(currency)}</p>
      {known ? <AnimatedMoney amountMinor={main.estimatedBalanceMinor ?? 0} currency={currency} className="ps-display" /> : <p className="ps-heading">Aucun solde déclaré</p>}
      <p className="ps-support" aria-live="polite">
        {settling ? "Mise à jour…" : `Déclaré + opérations depuis${others.length ? ` · ${others.join(", ")} à part` : ""}`}
      </p>
      {known ? <AccountsBar accounts={accounts} total={main} /> : null}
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
  return (
    <section className="ps-pockets" aria-labelledby="ps-pockets">
      <h2 id="ps-pockets" className="ps-heading ps-section-title">Mes comptes</h2>
      <ul className="ps-pockets-list" aria-label="Vos comptes">
        {accounts.map((a) => {
          const type = accountType(a.sourceType);
          const estimated = a.basis === "DECLARED_PLUS_FLOWS" && a.estimatedBalanceMinor != null;
          return (
            <li key={a.accountId}>
              <Link href={`/app/personnel/comptes/${a.accountId}`} className="ps-pocket-card" data-module={type.module}>
                <span className="ps-pocket-name">{a.accountName}{type.label !== a.accountName ? <span className="ps-caption">{type.label}</span> : null}</span>
                {estimated ? (
                  <span className="ps-pocket-figure">{formatPersonalMoney(a.estimatedBalanceMinor!, a.currency ?? "XOF")}<span className="ps-caption"> estimé</span></span>
                ) : (
                  <span className="ps-pocket-figure">Déclarer un solde<span className="ps-caption"> aucun solde, des flux</span></span>
                )}
              </Link>
            </li>
          );
        })}
        <li>
          <button type="button" className="ps-pocket-card ps-pocket-add" onClick={onAdd}>
            <Plus aria-hidden size={20} />
            <span className="ps-pocket-name">Ajouter un compte</span>
          </button>
        </li>
      </ul>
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
          <MonthSplit income={main.incomeMinor ?? 0} parts={[["kept", "Gardé", main.netMinor ?? 0], ["spent", "Dépenses", main.expensesMinor ?? 0], ["fees", "Frais de virement", main.transferFeesMinor ?? 0]]} />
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

/** What became of the month's income, when it covered the expenses; otherwise there is no whole to share. */
function MonthSplit({ income, parts }: { income: Minor; parts: ["kept" | "spent" | "fees", string, Minor][] }) {
  if (direction(income) !== "in" || direction(parts[0]![2]) === "out") return null;
  const whole = largest([income]);
  return <SplitBar parts={parts.map(([tone, label, minor]) => ({ key: tone, tone, label, fraction: share(minor, whole) }))} />;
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
  const features = useSpaceFeatures(useOpenSpace().id);
  const cats = analytics.data?.byCurrency?.find((c) => c.currency === currency)?.byCategory ?? [];
  const out = (name: string) => cats.find((c) => c.direction === "OUT" && c.categoryName === name && (c.operations ?? 0) > 0);
  const family = out("Famille et solidarité");
  const transport = out("Transport");
  const cash = accounts.find((a) => a.sourceType === "CASH");
  const items: { key: string; node: React.ReactNode }[] = [];
  const today = todayInLome();
  const last = shiftMonth(today.slice(0, 7), -1);
  // The first ten days: last month is over and still fresh. Afterwards it is one tap away in Analyse.
  if (features.data?.monthlySummary && Number(today.slice(8, 10)) <= 10) items.push({ key: "bilan", node: (
    <Story kicker="Mois terminé" title={`Bilan · ${monthTitle(last)}`} text="Ce qui est entré, ce qui est sorti, sur un seul écran."
      action={<Link href={`/app/personnel/bilan?mois=${last}`} className="ps-story-link">Voir le bilan</Link>} />
  ) });
  if (family) items.push({ key: "famille", node: (
    <Story kicker="Famille et solidarité" title={`${formatPersonalMoney(family.amountMinor ?? 0, currency)} ce mois-ci`}
      text={`${family.operations} envoi(s) ou aide(s) à vos proches.`} action={<Link href="/app/personnel/analyse" className="ps-story-link">Voir l&apos;analyse</Link>} />
  ) });
  if (cash) items.push({ key: "especes", node: (
    <Story kicker="Vos espèces"
      title={cash.declaredAsOf ? `Dernier comptage le ${shortDate(cash.declaredAsOf)}` : "Pas encore compté"}
      text="Comptez vos billets : l'estimation repartira de ce que vous avez vraiment."
      action={<button type="button" className="ps-story-link" onClick={() => onRecount(cash)}>Recompter</button>} />
  ) });
  if (transport) items.push({ key: "trajets", node: (
    <Story kicker="Vos trajets" title={`${transport.operations} trajet(s), ${formatPersonalMoney(transport.amountMinor ?? 0, currency)}`}
      text="Zémidjan, taxi-moto, bus : vos déplacements du mois." action={<Link href="/app/personnel/analyse" className="ps-story-link">Voir l&apos;analyse</Link>} />
  ) });
  // While the month loads, the section keeps its place: inserted later, it would push the page down (CLS).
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
      <ul className="ps-stories">{items.map((i) => <li key={i.key}>{i.node}</li>)}</ul>
    </section>
  );
}

function Story({ kicker, title, text, action }: { kicker: string; title: string; text: string; action: React.ReactNode }) {
  return (
    <article className="ps-story">
      <p className="ps-kicker">{kicker}</p>
      <h3 className="ps-story-title">{title}</h3>
      <p className="ps-support">{text}</p>
      {action}
    </article>
  );
}

/** The three latest operations; both legs of a transfer show as one line (its outgoing leg). */
function Recent() {
  const features = useSpaceFeatures(useOpenSpace().id);
  const [noting, setNoting] = useState(false);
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
        <EmptyState title="Votre première opération apparaîtra ici" text="Touchez + pour noter une dépense, une entrée ou un virement entre vos comptes. Elle compte dès qu'elle est enregistrée."
          action={features.data?.firstOperation ? <button type="button" className="ps-button" data-variant="quiet" aria-haspopup="dialog" onClick={() => setNoting(true)}>Noter une opération</button> : undefined} />
      ) : (
        <ul className="ps-card ps-rows ps-ops">
          {rows.map((op) => <OperationRow key={op.id} op={op} transfer={op.transferId ? transfers.detail(op.transferId) : undefined} withAccount />)}
        </ul>
      )}
      <Link href="/app/personnel/historique" className="ps-story-link">Tout l&apos;historique</Link>
      <BottomSheet open={noting} onClose={() => setNoting(false)} title="Ajouter une opération" detent="large">
        <AddSheetBody onDone={() => setNoting(false)} />
      </BottomSheet>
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
