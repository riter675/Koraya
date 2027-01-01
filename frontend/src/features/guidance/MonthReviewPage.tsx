"use client";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/DataTable";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useOrganization } from "@/features/organizations/useOrganization";
import { formatDateTime } from "@/lib/formatting/dates";
import { plural } from "@/lib/formatting/plural";
import { InsightFeedback } from "./business";
import { useMonthReview, useReviewMonth } from "./queries";
import { monthName, moveMonth } from "./wording";

const ITEMS: Record<string, { label: string; href: string; hint?: string }> = {
  STATEMENTS: { label: "Comptes sans mouvement importé ce mois-là", href: "/sources", hint: "Il manque peut-être un relevé, ou le compte n'a pas bougé." },
  MATCHES: { label: "Rapprochements à valider", href: "/reconciliation?tab=proposed" },
  EXCEPTIONS: { label: "Exceptions ouvertes", href: "/reconciliation?tab=exceptions" },
  EXPENSES: { label: "Dépenses à approuver", href: "/expenses?status=SUBMITTED" },
  PAYMENTS: { label: "Paiements à enregistrer", href: "/expenses?status=APPROVED" },
};

/** What is left to look at for a finished month, and who said it was looked at. Counts are the backend's. */
export function MonthReviewPage({ month }: { month?: string }) {
  const { orgId, permissions } = useOrganization();
  const q = useMonthReview(orgId, month);
  if (q.isPending) return <TableSkeleton rows={5} cols={2} />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data.enabled) return <ModularEmptyState title="Revue du mois indisponible" description="Cette fonction est désactivée pour l'instant. Vos données ne changent pas." />;
  return <Review key={q.data.month} orgId={orgId} view={q.data} mayReopen={permissions.has("RECONCILIATION_APPROVE")} />;
}

function Review({ orgId, view, mayReopen }: { orgId: string; view: NonNullable<ReturnType<typeof useMonthReview>["data"]>; mayReopen: boolean }) {
  const month = view.month!;
  const { complete, reopen } = useReviewMonth(orgId, month);
  const [confirming, setConfirming] = useState(false);
  const open = view.openItems ?? 0;
  const next = moveMonth(month, 1);
  const last = next >= new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lome", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
  const done = Boolean(view.completedAt);
  const nav = "inline-flex min-h-11 items-center gap-1.5 text-sm text-link hover:underline";
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Revue du mois" title={monthName(month)}
        description="Ce qu'il reste à regarder avant de passer au mois suivant. Ce n'est pas une clôture comptable : rien n'est verrouillé." />
      <nav aria-label="Choisir le mois" className="mb-4 flex justify-between">
        <Link className={nav} href={`/app/${orgId}/month-review?month=${moveMonth(month, -1)}`}><ArrowLeft aria-hidden className="size-4" />{monthName(moveMonth(month, -1))}</Link>
        {last ? null : <Link className={nav} href={`/app/${orgId}/month-review?month=${next}`}>{monthName(next)}<ArrowRight aria-hidden className="size-4" /></Link>}
      </nav>
      <Panel>
        <ul className="divide-y divide-line">
          {(view.items ?? []).filter((i) => i.key && ITEMS[i.key]).map((i) => {
            const item = ITEMS[i.key!]!;
            const n = i.pending ?? 0;
            return (
              <li key={i.key}>
                <Link href={`/app/${orgId}${item.href}`} className="flex min-h-14 items-center justify-between gap-4 px-5 py-3 hover:bg-canvas">
                  <span className="min-w-0">
                    <span className={n > 0 ? "block text-sm font-medium text-navy" : "block text-sm text-muted"}>{item.label}</span>
                    {n > 0 && item.hint ? <span className="block text-xs text-muted">{item.hint}</span> : null}
                  </span>
                  <span className={n > 0 ? "k-figure text-2xl text-navy" : "text-sm text-muted"}>{n > 0 ? n.toLocaleString("fr-FR") : "Rien à faire"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Panel>
      <div className="mt-6 flex flex-col gap-4">
        <FormError error={complete.error ?? reopen.error} />
        {done ? (
          <>
            <p role="status" className="text-sm text-navy">
              Revu par {view.completedByName} le {formatDateTime(view.completedAt)}
              {(view.openItemsAtCompletion ?? 0) > 0 ? `, avec ${plural(view.openItemsAtCompletion!, "point encore ouvert", "points encore ouverts")}` : ""}.
            </p>
            <InsightFeedback orgId={orgId} insight="MONTH_REVIEW" period={month} />
            {!mayReopen ? null : <div><Button variant="ghost" size="sm" className="-ml-3.5" loading={reopen.isPending} onClick={() => reopen.mutate()}>Rouvrir la revue</Button></div>}
          </>
        ) : view.canComplete ? (
          confirming && open > 0 ? (
            <div role="group" aria-label="Confirmer la revue" className="flex flex-col gap-3">
              <p className="text-sm text-navy">Il reste {plural(open, "point ouvert", "points ouverts")}. Vous pourrez encore les traiter ensuite.</p>
              <div className="flex flex-wrap gap-3">
                <Button variant="secondary" onClick={() => setConfirming(false)}>Continuer la revue</Button>
                <Button variant="secondary" loading={complete.isPending} onClick={() => complete.mutate(true, { onSuccess: () => setConfirming(false) })}>Terminer quand même</Button>
              </div>
            </div>
          ) : <div><Button loading={complete.isPending} onClick={() => (open > 0 ? setConfirming(true) : complete.mutate(false))}>J&apos;ai revu ce mois</Button></div>
        ) : <p className="text-sm text-muted">Une personne qui valide les rapprochements pourra marquer ce mois comme revu.</p>}
      </div>
    </>
  );
}
