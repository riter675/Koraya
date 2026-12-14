"use client";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { EmptyState, ErrorBanner, Loading, Skeleton } from "@/components/personal/States";
import type { Minor } from "@/lib/formatting/money";
import {
  calendarWeeks, heatLevel, largest, monthAbbr, monthPeriod, monthTitle, parseMonth, periodLabel, share, shiftMonth, sixMonths,
  type MonthPeriod,
} from "../analysis";
import { usePersonalAnalytics, type PersonalAnalytics } from "../data";
import { historyHref } from "../history";
import { direction, formatPersonalMoney } from "../money";
import { todayInLome } from "../onboarding";
import { currencyLabel, longDate } from "../present";
import { useOpenSpace } from "../space";
import { MonthCard } from "./Home";

type CurrencyAnalytics = NonNullable<PersonalAnalytics["byCurrency"]>[number];
type PeriodFlow = NonNullable<CurrencyAnalytics["byMonth"]>[number];

const analyse$ = (month: string) => `/app/personnel/analyse?mois=${month}`;

/**
 * Analyse (lot P3.5, decision D2). Every amount comes from the backend: `personal-overview` for the month's net (the
 * forest card, shared with the home) and `personal-analytics` for the breakdowns — by month (one call for the six
 * months), by category, by account and category, by day. The screen draws them and never adds, subtracts or
 * re-aggregates (amendment 3): bar lengths and calendar shades are ratios computed in BigInt, for drawing only.
 * Currencies are shown one at a time, never added together.
 */
export function Analysis({ requestedMonth }: { requestedMonth?: string | string[] }) {
  const today = todayInLome();
  const month = parseMonth(requestedMonth, today);
  const period = monthPeriod(month, today);
  return <AnalysisMonth key={month} period={period} today={today} />;
}

function AnalysisMonth({ period, today }: { period: MonthPeriod; today: string }) {
  const space = useOpenSpace();
  const analytics = usePersonalAnalytics({ from: period.from, to: period.to });
  const currencies = (analytics.data?.byCurrency ?? []).map((c) => c.currency ?? "XOF");
  const [picked, setPicked] = useState<string | null>(null);
  const currency = picked && currencies.includes(picked) ? picked
    : currencies.includes(space.defaultCurrency) ? space.defaultCurrency : currencies[0] ?? space.defaultCurrency;
  const data = analytics.data?.byCurrency?.find((c) => c.currency === currency);
  const current = period.month === today.slice(0, 7);
  const groupId = useId();

  return (
    <div className="ps-stack" data-gap="24">
      <h1 className="ps-title">Analyse</h1>
      <nav className="ps-month-nav" aria-label="Choisir le mois">
        <Link className="ps-icon-link" href={analyse$(shiftMonth(period.month, -1))} aria-label={`Mois précédent : ${monthTitle(shiftMonth(period.month, -1))}`}>
          <ChevronLeft aria-hidden size={22} />
        </Link>
        <p className="ps-heading" aria-live="polite">{monthTitle(period.month)}{period.partial ? <span className="ps-muted"> · en cours</span> : null}</p>
        {current ? <span className="ps-icon-link" aria-hidden data-disabled="true"><ChevronRight size={22} /></span> : (
          <Link className="ps-icon-link" href={analyse$(shiftMonth(period.month, 1))} aria-label={`Mois suivant : ${monthTitle(shiftMonth(period.month, 1))}`}>
            <ChevronRight aria-hidden size={22} />
          </Link>
        )}
      </nav>

      {currencies.length > 1 ? (
        <div className="ps-stack" data-gap="8">
          <div role="radiogroup" aria-labelledby={groupId} className="ps-segmented">
            <span id={groupId} className="sr-only">Devise affichée</span>
            {currencies.map((c) => (
              <label key={c} className="ps-segment">
                <input type="radio" name={`${groupId}-cur`} checked={c === currency} onChange={() => setPicked(c)} />
                <span>{currencyLabel(c)}</span>
              </label>
            ))}
          </div>
          <p className="ps-caption ps-muted">Chaque devise est montrée à part : KORAYA ne les additionne jamais et n&apos;invente aucun taux.</p>
        </div>
      ) : null}

      <MonthCard period={{ from: period.from, to: period.to, label: periodLabel(period) }} currency={currency} />

      <MonthStrip period={period} today={today} currency={currency} />

      {analytics.isPending ? <Loading what="de l'analyse du mois"><Skeleton shape="block" /></Loading>
        : analytics.isError ? <ErrorBanner error={analytics.error} onRetry={() => void analytics.refetch()} />
          : !data ? (
            <EmptyState title={`Rien à analyser en ${monthTitle(period.month).toLowerCase()}`}
              text="Aucune opération comptée ce mois-ci. Les opérations exclues, annulées et les virements entre vos comptes ne comptent pas." />
          ) : <Views data={data} period={period} currency={currency} />}
    </div>
  );
}

// ------------------------------------------------------------------ six months

/** Six months of the backend's `byMonth` (one call), income and expenses side by side; a month opens its analysis. */
function MonthStrip({ period, today, currency }: { period: MonthPeriod; today: string; currency: string }) {
  const six = sixMonths(period.month, today);
  const strip = usePersonalAnalytics({ from: six.from, to: six.to });
  if (strip.isPending) return <Skeleton shape="chart" />;
  if (strip.isError) return <ErrorBanner error={strip.error} onRetry={() => void strip.refetch()} />;
  const byMonth = new Map((strip.data.byCurrency?.find((c) => c.currency === currency)?.byMonth ?? []).map((m) => [m.period, m]));
  const rows = six.months.map((m) => ({ month: m, flow: byMonth.get(m) }));
  const max = largest(rows.flatMap((r) => [r.flow?.incomeMinor ?? 0, r.flow?.expensesMinor ?? 0]));
  const current = today.slice(0, 7);
  const money = (v: Minor | undefined) => formatPersonalMoney(v ?? 0, currency);

  return (
    <section className="ps-card ps-stack ps-chart-card" data-gap="12" aria-labelledby="ps-six-title">
      <h2 id="ps-six-title" className="ps-heading">Six mois, {currencyLabel(currency)}</h2>
      <ul className="ps-legend" aria-label="Légende">
        <li><span className="ps-swatch" data-series="in" aria-hidden />Entrées</li>
        <li><span className="ps-swatch" data-series="out" aria-hidden />Dépenses</li>
      </ul>
      <ol className="ps-months">
        {rows.map(({ month, flow }) => {
          const partial = month === current && period.partial;
          // The accessible name starts with the visible text (WCAG 2.5.3), then says what the bars show.
          const details = ` ${month.slice(0, 4)}${partial ? " (en cours)" : ""} : entrées ${money(flow?.incomeMinor)}, dépenses ${money(flow?.expensesMinor)}${direction(flow?.transferFeesMinor ?? 0) === "in" ? `, frais de virement ${money(flow?.transferFeesMinor)}` : ""}`;
          return (
            <li key={month}>
              <Link href={analyse$(month)} className="ps-month-col" aria-current={month === period.month ? "true" : undefined} data-partial={partial || undefined}>
                <svg className="ps-month-bars" viewBox="0 0 40 100" preserveAspectRatio="none" aria-hidden focusable="false">
                  <Bar x={3} value={flow?.incomeMinor ?? 0} max={max} series="in" />
                  <Bar x={21} value={flow?.expensesMinor ?? 0} max={max} series="out" />
                </svg>
                <span className="ps-caption">{monthAbbr(month)}{partial ? "*" : ""} <span className="sr-only">{details.trimStart()}</span></span>
              </Link>
            </li>
          );
        })}
      </ol>
      {period.partial || rows.some((r) => r.month === current) ? <p className="ps-caption ps-muted">* Mois en cours : il n&apos;est pas complet, comparez-le avec prudence.</p> : null}
      <details className="ps-details">
        <summary>Voir en tableau</summary>
        <table className="ps-table">
          <caption className="sr-only">Entrées, dépenses et frais de virement par mois, en {currencyLabel(currency)}</caption>
          <thead><tr><th scope="col">Mois</th><th scope="col">Entrées</th><th scope="col">Dépenses</th><th scope="col">Frais</th></tr></thead>
          <tbody>
            {rows.map(({ month, flow }) => (
              <tr key={month}>
                <th scope="row">{monthTitle(month)}{month === current && period.partial ? "*" : ""}</th>
                <td>{money(flow?.incomeMinor)}</td><td>{money(flow?.expensesMinor)}</td><td>{money(flow?.transferFeesMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

/** A column anchored to the baseline; its height is the backend amount's share of the largest one (drawing only). */
function Bar({ x, value, max, series }: { x: number; value: Minor; max: bigint; series: "in" | "out" }) {
  const h = share(value, max) * 100;
  if (h <= 0) return <rect x={x} y={99} width={16} height={1} className="ps-bar-empty" />;
  return <rect x={x} y={100 - h} width={16} height={h} rx={2} className="ps-bar" data-series={series} />;
}

// ------------------------------------------------------------------ the month's views

type View = "categories" | "flows" | "days";
const VIEWS: { id: View; label: string }[] = [{ id: "categories", label: "Catégories" }, { id: "flows", label: "Flux" }, { id: "days", label: "Jours" }];

function Views({ data, period, currency }: { data: CurrencyAnalytics; period: MonthPeriod; currency: string }) {
  const [view, setView] = useState<View>("categories");
  const base = useId();
  const refs = useRef<Record<View, HTMLButtonElement | null>>({ categories: null, flows: null, days: null });
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const i = VIEWS.findIndex((v) => v.id === view);
    const next = VIEWS[(i + (e.key === "ArrowRight" ? 1 : VIEWS.length - 1)) % VIEWS.length]!.id;
    setView(next);
    refs.current[next]?.focus();
  };
  return (
    <section aria-label="Détail du mois">
      <div role="tablist" aria-label="Vues de l'analyse" className="ps-tabs" onKeyDown={onKey}>
        {VIEWS.map((v) => (
          <button key={v.id} ref={(el) => { refs.current[v.id] = el; }} type="button" role="tab" id={`${base}-${v.id}`} aria-controls={`${base}-${v.id}-panel`}
            aria-selected={view === v.id} tabIndex={view === v.id ? 0 : -1} className="ps-tab-btn" onClick={() => setView(v.id)}>
            {v.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${base}-${view}-panel`} aria-labelledby={`${base}-${view}`} tabIndex={0} className="ps-tabpanel">
        {view === "categories" ? <Categories data={data} period={period} currency={currency} />
          : view === "flows" ? <Flows data={data} period={period} currency={currency} />
            : <Days data={data} period={period} currency={currency} />}
      </div>
    </section>
  );
}

/** One line of a breakdown: name, how many operations, the backend's amount, and a bar in one hue. */
function FlowLine({ name, count, amount, fraction, href, note }: { name: string; count?: number; amount: string; fraction: number; href?: string; note?: string }) {
  const body = (
    <>
      <span className="ps-flow-text">
        <span className="ps-op-title">{name}</span>
        <span className="ps-caption ps-muted">{note ?? `${count ?? 0} opération${(count ?? 0) > 1 ? "s" : ""}`}</span>
      </span>
      <span className="ps-flow-amount">{amount}</span>
      <svg className="ps-flow-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden focusable="false">
        <rect x={0} y={0} width={100} height={6} rx={3} className="ps-bar-track" />
        {fraction > 0 ? <rect x={0} y={0} width={Math.max(fraction * 100, 2)} height={6} rx={3} className="ps-bar" data-series="one" /> : null}
      </svg>
    </>
  );
  return <li className="ps-flow">{href ? <Link href={href} className="ps-flow-link">{body}</Link> : <div className="ps-flow-link">{body}</div>}</li>;
}

const MAX_SHOWN = 6;

function Categories({ data, period, currency }: { data: CurrencyAnalytics; period: MonthPeriod; currency: string }) {
  const [dir, setDir] = useState<"OUT" | "IN">("OUT");
  const [all, setAll] = useState(false);
  const id = useId();
  const list = (data.byCategory ?? []).filter((c) => c.direction === dir);
  const max = largest(list.map((c) => c.amountMinor ?? 0));
  const shown = all ? list : list.slice(0, MAX_SHOWN);
  const fees = dir === "OUT" && direction(data.transferFeesMinor ?? 0) === "in";
  return (
    <div className="ps-stack" data-gap="12">
      <div role="radiogroup" aria-labelledby={id} className="ps-segmented">
        <span id={id} className="sr-only">Sens</span>
        {(["OUT", "IN"] as const).map((d) => (
          <label key={d} className="ps-segment">
            <input type="radio" name={`${id}-dir`} checked={dir === d} onChange={() => { setDir(d); setAll(false); }} />
            <span>{d === "OUT" ? "Dépenses" : "Entrées"}</span>
          </label>
        ))}
      </div>
      <p className="ps-support">
        {dir === "OUT" ? "Dépenses" : "Entrées"} du mois :{" "}
        <strong>{formatPersonalMoney(dir === "OUT" ? data.expensesMinor ?? 0 : data.incomeMinor ?? 0, currency)}</strong>
        {fees ? <>, et {formatPersonalMoney(data.transferFeesMinor!, currency)} de frais de virement comptés à part</> : null}.
      </p>
      {list.length === 0 ? <p className="ps-support">{dir === "OUT" ? "Aucune dépense comptée ce mois-ci." : "Aucune entrée comptée ce mois-ci."}</p> : (
        <ul className="ps-card ps-rows ps-flows">
          {shown.map((c) => (
            <FlowLine key={`${c.categoryId ?? "none"}`} name={c.categoryName ?? "Sans catégorie"} count={c.operations}
              amount={formatPersonalMoney(c.amountMinor ?? 0, currency)} fraction={share(c.amountMinor ?? 0, max)}
              href={historyHref({ category: c.categoryId ?? "none", kind: dir === "OUT" ? "out" : "in", from: period.from, to: period.to, state: "counted" })} />
          ))}
          {fees ? <FlowLine name="Frais de virement" note="comptés à part, sans catégorie" amount={formatPersonalMoney(data.transferFeesMinor!, currency)} fraction={share(data.transferFeesMinor!, max)} /> : null}
        </ul>
      )}
      {list.length > MAX_SHOWN ? (
        <button type="button" className="ps-button" data-variant="quiet" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? "Montrer les 6 premières" : `Voir les ${list.length} catégories`}
        </button>
      ) : null}
      <p className="ps-caption ps-muted">Une catégorie ouvre ses opérations du mois dans l&apos;historique.</p>
    </div>
  );
}

/** Account → category: for each account, the backend's totals, then where its money went and where it came from. */
function Flows({ data, period, currency }: { data: CurrencyAnalytics; period: MonthPeriod; currency: string }) {
  const [accountId, setAccountId] = useState("");
  const id = useId();
  const accounts = data.byAccount ?? [];
  const shown = accountId ? accounts.filter((a) => a.accountId === accountId) : accounts;
  return (
    <div className="ps-stack" data-gap="16">
      <div className="ps-field">
        <label htmlFor={id} className="ps-label">Compte</label>
        <select id={id} className="ps-input" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Tous les comptes</option>
          {accounts.map((a) => <option key={a.accountId} value={a.accountId}>{a.accountName}</option>)}
        </select>
      </div>
      {shown.map((a) => {
        const lines = (data.byAccountCategory ?? []).filter((l) => l.accountId === a.accountId);
        const out = lines.filter((l) => l.direction === "OUT");
        const inn = lines.filter((l) => l.direction === "IN" && !l.transferFees);
        const max = largest(lines.map((l) => l.amountMinor ?? 0));
        const link = (l: (typeof lines)[number]) => l.transferFees ? undefined : historyHref({
          accountId: a.accountId!, category: l.categoryId ?? "none", kind: l.direction === "OUT" ? "out" : "in", from: period.from, to: period.to, state: "counted",
        });
        const line = (l: (typeof lines)[number]) => (
          <FlowLine key={`${l.direction}-${l.categoryId ?? (l.transferFees ? "fees" : "none")}`}
            name={l.transferFees ? "Frais de virement" : l.categoryName ?? "Sans catégorie"} count={l.operations}
            note={l.transferFees ? "comptés à part, sans catégorie" : undefined}
            amount={formatPersonalMoney(l.amountMinor ?? 0, currency)} fraction={share(l.amountMinor ?? 0, max)} href={link(l)} />
        );
        return (
          <section key={a.accountId} className="ps-card ps-stack ps-flow-account" data-gap="12" aria-labelledby={`${id}-${a.accountId}`}>
            <h3 id={`${id}-${a.accountId}`} className="ps-heading">{a.accountName}</h3>
            <dl className="ps-rows">
              <Pair term="Entrées">+ {formatPersonalMoney(a.incomeMinor ?? 0, currency)}</Pair>
              <Pair term="Dépenses">− {formatPersonalMoney(a.expensesMinor ?? 0, currency)}</Pair>
              {direction(a.transferFeesMinor ?? 0) === "in" ? <Pair term="Frais de virement">− {formatPersonalMoney(a.transferFeesMinor!, currency)}</Pair> : null}
            </dl>
            {out.length ? <><h4 className="ps-label">Où part l&apos;argent</h4><ul className="ps-rows ps-flows">{out.map(line)}</ul></> : null}
            {inn.length ? <><h4 className="ps-label">D&apos;où vient l&apos;argent</h4><ul className="ps-rows ps-flows">{inn.map(line)}</ul></> : null}
          </section>
        );
      })}
      <p className="ps-caption ps-muted">Les virements entre vos comptes ne sont ni des entrées ni des dépenses ; leurs frais sont comptés sur le compte d&apos;où l&apos;argent est parti.</p>
    </div>
  );
}

function Pair({ term, children }: { term: string; children: ReactNode }) {
  return <div className="ps-row"><dt className="ps-muted">{term}</dt><dd>{children}</dd></div>;
}

const WEEKDAYS = [["L", "lundi"], ["M", "mardi"], ["M", "mercredi"], ["J", "jeudi"], ["V", "vendredi"], ["S", "samedi"], ["D", "dimanche"]] as const;

/** The month's calendar: each day shaded by its expenses (the backend's `byDay`), a day opens its figures and operations. */
function Days({ data, period, currency }: { data: CurrencyAnalytics; period: MonthPeriod; currency: string }) {
  const [day, setDay] = useState<string | null>(null);
  const byDay = new Map((data.byDay ?? []).map((d) => [d.period, d] as const));
  const max = largest((data.byDay ?? []).map((d) => d.expensesMinor ?? 0));
  const weeks = calendarWeeks(period.month);
  const picked = day ? byDay.get(day) : undefined;
  const say = (d: string, f: PeriodFlow | undefined) => `${longDate(d)} : ${f && direction(f.expensesMinor ?? 0) === "in" ? `dépenses ${formatPersonalMoney(f.expensesMinor!, currency)}` : "aucune dépense"}`;
  return (
    <div className="ps-stack" data-gap="12">
      <table className="ps-calendar">
        <caption className="sr-only">Dépenses par jour, {monthTitle(period.month)}, en {currencyLabel(currency)}</caption>
        <thead><tr>{WEEKDAYS.map(([s, l], i) => <th key={i} scope="col"><abbr title={l}>{s}</abbr></th>)}</tr></thead>
        <tbody>
          {weeks.map((w, i) => (
            <tr key={i}>
              {w.map((d, j) => {
                if (!d) return <td key={j} />;
                const f = byDay.get(d);
                const future = d > period.to;
                return (
                  <td key={j}>
                    <button type="button" className="ps-day-cell" data-level={future ? undefined : heatLevel(f?.expensesMinor ?? 0, max)}
                      disabled={future} aria-pressed={day === d} aria-label={future ? `${longDate(d)} : à venir` : say(d, f)} onClick={() => setDay(d === day ? null : d)}>
                      {Number(d.slice(8, 10))}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ps-heat-legend" aria-hidden>
        <span className="ps-caption ps-muted">Moins</span>
        {[0, 1, 2, 3, 4].map((l) => <span key={l} className="ps-day-swatch" data-level={l} />)}
        <span className="ps-caption ps-muted">Plus de dépenses</span>
      </div>
      <div aria-live="polite">
        {day ? (
          <div className="ps-card ps-stack ps-day-panel" data-gap="8">
            <h3 className="ps-heading">{longDate(day)}</h3>
            {picked ? (
              <dl className="ps-rows">
                <Pair term="Dépenses">− {formatPersonalMoney(picked.expensesMinor ?? 0, currency)}</Pair>
                <Pair term="Entrées">+ {formatPersonalMoney(picked.incomeMinor ?? 0, currency)}</Pair>
                {direction(picked.transferFeesMinor ?? 0) === "in" ? <Pair term="Frais de virement">− {formatPersonalMoney(picked.transferFeesMinor!, currency)}</Pair> : null}
              </dl>
            ) : <p className="ps-support">Aucune opération comptée ce jour-là.</p>}
            <Link className="ps-story-link" href={historyHref({ from: day, to: day })}>Voir les opérations de ce jour</Link>
          </div>
        ) : <p className="ps-caption ps-muted">Touchez un jour pour voir ses montants et ses opérations. Les frais de virement sont donnés à part, ils ne colorent pas le jour.</p>}
      </div>
      <details className="ps-details">
        <summary>Voir en liste</summary>
        <ul className="ps-rows ps-day-list">
          {(data.byDay ?? []).map((d) => (
            <li key={d.period} className="ps-row">
              <span>{longDate(d.period!)}</span>
              <span>{direction(d.expensesMinor ?? 0) === "in" ? `− ${formatPersonalMoney(d.expensesMinor!, currency)}` : "—"}{direction(d.incomeMinor ?? 0) === "in" ? ` · + ${formatPersonalMoney(d.incomeMinor!, currency)}` : ""}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
