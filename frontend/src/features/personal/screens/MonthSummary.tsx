"use client";
import Link from "next/link";
import { EmptyState, ErrorBanner, Loading, Skeleton } from "@/components/personal/States";
import { PersonalFeedback } from "@/features/guidance/personal";
import { useSpaceFeatures } from "@/features/guidance/queries";
import { monthPeriod, monthTitle, parseMonth, periodLabel, shiftMonth } from "../analysis";
import { usePersonalAnalytics } from "../data";
import { historyHref } from "../history";
import { formatPersonalMoney } from "../money";
import { todayInLome } from "../onboarding";
import { useOpenSpace } from "../space";
import { MonthCard } from "./Home";

/**
 * Bilan du mois: one finished month on one screen. The same backend figures as Analyse, in the backend's order, with
 * nothing added or judged: no score, no comparison with other people, no advice.
 */
export function MonthSummary({ requestedMonth }: { requestedMonth?: string | string[] }) {
  const space = useOpenSpace();
  const features = useSpaceFeatures(space.id);
  const today = todayInLome();
  const last = shiftMonth(today.slice(0, 7), -1);
  const asked = requestedMonth === undefined ? last : parseMonth(requestedMonth, today);
  const month = asked > last ? last : asked;
  const period = monthPeriod(month, today);
  const currency = space.defaultCurrency;
  const analytics = usePersonalAnalytics({ from: period.from, to: period.to });
  const top = (analytics.data?.byCurrency?.find((c) => c.currency === currency)?.byCategory ?? []).filter((c) => c.direction === "OUT").slice(0, 3);

  if (features.data && !features.data.monthlySummary) {
    return <EmptyState level={1} title="Bilan indisponible" text="Cette page est désactivée pour l'instant. L'analyse de vos mois reste accessible." action={<Link className="ps-story-link" href="/app/personnel/analyse">Voir l&apos;analyse</Link>} />;
  }
  return (
    <div className="ps-stack" data-gap="24">
      <h1 className="ps-title">Bilan · {monthTitle(month)}</h1>
      <MonthCard period={{ from: period.from, to: period.to, label: periodLabel(period) }} currency={currency} />
      {analytics.isPending ? <Loading what="du bilan"><Skeleton shape="block" /></Loading>
        : analytics.isError ? <ErrorBanner error={analytics.error} onRetry={() => void analytics.refetch()} />
          : top.length === 0 ? null : (
            <section aria-labelledby="ps-top">
              <h2 id="ps-top" className="ps-heading ps-section-title">Vos premières dépenses</h2>
              <ul className="ps-card ps-rows">
                {top.map((c) => (
                  <li key={c.categoryId ?? "none"}>
                    <Link className="ps-row" href={historyHref({ category: c.categoryId ?? "none", kind: "out", from: period.from, to: period.to, state: "counted" })}>
                      <span>{c.categoryName ?? "Sans catégorie"}</span><span>{formatPersonalMoney(c.amountMinor ?? 0, currency)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
      <Link className="ps-story-link" href={`/app/personnel/analyse?mois=${month}`}>Voir l&apos;analyse complète</Link>
      <PersonalFeedback spaceId={space.id} insight="MONTHLY_SUMMARY" period={month} />
    </div>
  );
}
