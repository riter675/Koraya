"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Provenance } from "@/components/finance/Provenance";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Panel } from "@/components/ui/DataTable";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAccounts } from "@/features/financial-data/queries";
import { FirstSteps, UsageChoice } from "@/features/guidance/business";
import { useFirstSteps, useSpaceFeatures } from "@/features/guidance/queries";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { formatRelative, presetPeriod } from "@/lib/formatting/dates";
import { currencySymbol, formatAmount } from "@/lib/formatting/money";
import { plural } from "@/lib/formatting/plural";
import { IMPORT_STATUS, statusOf } from "@/lib/formatting/status";

/**
 * One line of the "to do" ledger: what, how many, where to act. Counts come from the API's totalItems, never
 * estimated; a count that could not be read says so instead of showing 0. A line with nothing to do steps back (muted) so the lines that need attention stand out.
 */
function WorkItem({ href, label, query, hint }: { href: string; label: string; query: { data?: number; isPending: boolean; isError: boolean }; hint: string }) {
  const count = query.data;
  const failed = query.isError && count === undefined;
  const pending = (count ?? 0) > 0;
  return (
    <li>
      <Link href={href} className="group -mx-3 flex items-center justify-between gap-4 rounded-sm px-3 py-3.5 transition-colors duration-[var(--duration-micro)] hover:bg-ivory">
        <span className="min-w-0">
          <span className={pending || failed ? "block text-[0.9375rem] font-medium text-navy" : "block text-[0.9375rem] text-muted"}>{label}</span>
          {pending ? <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-link">{hint}<ArrowRight aria-hidden className="size-3 transition-transform duration-[var(--duration-micro)] group-hover:translate-x-0.5" /></span> : failed ? <span className="mt-0.5 block text-xs text-danger">Nombre indisponible : ouvrez la page pour vérifier.</span> : null}
        </span>
        {query.isPending ? <Skeleton className="h-8 w-10" /> : failed ? <span className="text-sm text-muted">Indisponible</span> : <span className={pending ? "k-figure text-[2rem] leading-none text-navy" : "k-figure text-[2rem] leading-none text-muted/70"}>{count!.toLocaleString("fr-FR")}</span>}
      </Link>
    </li>
  );
}

function useCount(enabled: boolean, key: readonly unknown[], fn: () => Promise<{ totalItems?: number }>) {
  return useQuery({ queryKey: key, enabled, queryFn: fn, select: (r) => r.totalItems ?? 0 });
}

export function OverviewPage() {
  const { orgId, permissions, org: organization } = useOrganization();
  const base = `/app/${orgId}`;
  const month = presetPeriod("month");
  const monthName = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month.from}T00:00:00Z`));
  const can = (p: Parameters<typeof permissions.has>[0]) => permissions.has(p);
  const proposals = useCount(can("RECONCILIATION_READ"), keys.scoped(orgId, "reconciliation", "matches", "PROPOSED", "count"),
    () => unwrap(api.GET("/api/v1/organizations/{orgId}/reconciliation/matches", { params: { path: { orgId }, query: { status: "PROPOSED", size: 1 } } })));
  const exceptions = useCount(can("RECONCILIATION_READ"), keys.scoped(orgId, "reconciliation", "exceptions", "OPEN", "count"),
    () => unwrap(api.GET("/api/v1/organizations/{orgId}/reconciliation/exceptions", { params: { path: { orgId }, query: { status: "OPEN", size: 1 } } })));
  const submitted = useCount(can("EXPENSE_READ"), keys.scoped(orgId, "expenses", "SUBMITTED", "count"),
    () => unwrap(api.GET("/api/v1/organizations/{orgId}/expenses", { params: { path: { orgId }, query: { status: "SUBMITTED", size: 1 } } })));
  const toPay = useCount(can("EXPENSE_READ"), keys.scoped(orgId, "expenses", "APPROVED", "count"),
    () => unwrap(api.GET("/api/v1/organizations/{orgId}/expenses", { params: { path: { orgId }, query: { status: "APPROVED", size: 1 } } })));
  const features = useSpaceFeatures(orgId);
  const accounts = useAccounts(orgId);
  const imports = useQuery({
    queryKey: keys.scoped(orgId, "imports", "recent"),
    enabled: can("IMPORT_READ"),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/imports", { params: { path: { orgId }, query: { page: 0, size: 5 } } })),
  });

  // While the first statement is still one of the first steps, the empty blocks below do not repeat its button.
  const firstSteps = useFirstSteps(orgId);
  const starting = Boolean(firstSteps.data?.visible && firstSteps.data.steps?.some((s) => s.key === "STATEMENT_IMPORTED" && !s.done));

  // The first steps sit above the figures: the rest is shown once we know whether they are there, so that nothing jumps under
  // the finger. It is mounted meanwhile, so its own requests are already running; a failed read does not hold it back.
  const settling = firstSteps.isPending && firstSteps.failureCount === 0;

  const work: ReactNode[] = [];
  if (can("RECONCILIATION_READ")) {
    work.push(<WorkItem key="p" href={`${base}/reconciliation?tab=proposed`} label="Rapprochements à valider" query={proposals} hint="Valider" />);
    work.push(<WorkItem key="e" href={`${base}/reconciliation?tab=exceptions`} label="Exceptions ouvertes" query={exceptions} hint="Traiter" />);
  }
  if (can("EXPENSE_READ")) {
    work.push(<WorkItem key="s" href={`${base}/expenses?status=SUBMITTED`} label="Dépenses à approuver" query={submitted} hint="Examiner" />);
    work.push(<WorkItem key="a" href={`${base}/expenses?status=APPROVED`} label="Paiements à enregistrer" query={toPay} hint="Enregistrer" />);
  }

  return (
    <>
      <ArchitecturalSectionHeader eyebrow={`Vue d'ensemble · ${monthName}`} title={organization?.tradeName || organization?.legalName || "Organisation"}
        description="Ce qui demande votre attention, et les flux importés du mois en cours." />
      <FirstSteps orgId={orgId} />
      {settling ? <FlowsSkeleton /> : null}
      <div className={settling ? "hidden" : undefined}>
      <div className={work.length > 0 && can("TRANSACTION_READ") ? "mb-12 grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1.45fr)_minmax(18rem,1fr)]" : "mb-12"}>
        {can("TRANSACTION_READ") ? (
          <section aria-labelledby="flows" className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 id="flows" className="k-eyebrow text-muted">Flux importés · {monthName}</h2><Provenance kind="imported" /></div>
            <MonthFlows orgId={orgId} from={month.from} to={month.to} action={can("IMPORT_CREATE") && !starting ? <ButtonLink href={`${base}/imports/new`} variant="secondary">Importer un relevé</ButtonLink> : undefined} />
            <p className="mt-5 max-w-xl text-xs leading-relaxed text-muted">Relevés bancaires et opérateurs uniquement : les livres internes sont exclus pour ne pas compter deux fois les mêmes flux. Ce n&apos;est pas un solde bancaire vérifié.</p>
          </section>
        ) : null}
        {work.length > 0 ? (
          <section aria-labelledby="todo" className="k-panel self-start px-5 pt-5 pb-2 lg:px-7">
            <h2 id="todo" className="k-eyebrow mb-1 text-muted">À traiter</h2>
            <ul className="divide-y divide-line">{work}</ul>
            {can("RECONCILIATION_READ") && features.data?.monthReview ? <Link href={`${base}/month-review`} className="mt-2 inline-flex min-h-11 items-center text-sm text-link hover:underline">Revue du mois dernier</Link> : null}
          </section>
        ) : null}
      </div>
      {can("IMPORT_READ") ? (
        <section aria-labelledby="imports">
          <div className="mb-3 flex items-baseline justify-between border-b border-line pb-3">
            <h2 id="imports" className="font-display text-2xl text-navy">Derniers imports</h2>
            <Link href={`${base}/imports`} className="inline-flex min-h-11 items-center text-sm text-link hover:underline lg:min-h-0">Tous les imports</Link>
          </div>
          <Panel>
            {imports.isPending ? <div className="p-4"><Skeleton className="h-20" /></div> : imports.isError ? <div className="p-4"><ErrorPanel error={imports.error} onRetry={() => void imports.refetch()} /></div> : (imports.data?.items ?? []).length === 0 ? (
              <ModularEmptyState title="Aucun import" description="Importez un relevé bancaire ou mobile money pour commencer."
                action={can("IMPORT_CREATE") && !starting ? <ButtonLink href={`${base}/imports/new`} variant="secondary">Importer un relevé</ButtonLink> : undefined} />
            ) : (
              <ul className="divide-y divide-line">
                {imports.data!.items!.map((i) => {
                  const s = statusOf(IMPORT_STATUS, i.status);
                  return (
                    <li key={i.id}>
                      <Link href={`${base}/imports/${i.id}`} className="flex min-h-11 items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-canvas">
                        <span className="min-w-0"><span className="block truncate font-medium text-navy">{i.fileName}</span><span className="text-xs text-muted">{accounts.data?.find((a) => a.id === i.accountId)?.name ?? "Compte"} · {formatRelative(i.createdAt)}</span></span>
                        <Badge tone={s.tone}>{s.label}</Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </section>
      ) : null}
      <UsageChoice once />
      </div>
    </>
  );
}

/** Same room as the month's figures, so that they replace it in place. */
function FlowsSkeleton() {
  return <div className="flex flex-col"><Skeleton className="h-[8.5rem] rounded-[20px] lg:h-[11.25rem]" /><Skeleton className="mx-3 mt-2 h-[4.5rem] rounded-[18px] lg:mx-5" /><Skeleton className="mt-4 h-3 w-40" /></div>;
}

/**
 * Month totals from the cash-flow report (internal books excluded by default), one statement per currency: the net
 * flow as the headline figure, inflow and outflow as rules proportional to the larger of the two.
 */
function MonthFlows({ orgId, from, to, action }: { orgId: string; from: string; to: string; action?: ReactNode }) {
  const q = useQuery({
    queryKey: keys.scoped(orgId, "reports", "cash-flow", { from, to, granularity: "MONTH", overview: true }),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/reports/cash-flow", { params: { path: { orgId }, query: { from, to, granularity: "MONTH" } } })),
  });
  if (q.isPending) return <FlowsSkeleton />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} title="Impossible de charger les flux du mois" />;
  if ((q.data.currencies ?? []).length === 0) {
    return <Panel><ModularEmptyState title="Aucun flux importé ce mois-ci" description="Les entrées et sorties apparaîtront après l'import d'un relevé." action={action} /></Panel>;
  }
  return (
    <div className="flex flex-col gap-10">
      {q.data.currencies!.map((c) => {
        const cur = c.currency!;
        const inflow = Number(c.totals?.inflowMinor ?? 0), outflow = Math.abs(Number(c.totals?.outflowMinor ?? 0));
        const max = Math.max(inflow, outflow, 1);
        const net = c.totals?.netMinor ?? 0;
        return (
          <div key={cur}>
            <div className="k-hero px-5 pt-6 pb-11 lg:px-8 lg:pt-8 lg:pb-13">
            <p className="text-sm text-hero-muted">Flux net · {cur}</p>
            <p className="k-figure mt-1 text-[clamp(2.75rem,6vw,4.5rem)] leading-none text-on-hero">
              {formatAmount(net, cur, { signed: true })}<span className="ml-3 align-baseline font-sans text-lg font-normal tracking-normal text-hero-muted">{currencySymbol(cur)}</span>
            </p>
            </div>
            <dl className="k-glass relative mx-3 -mt-5 grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 rounded-[18px] px-4 py-4 text-sm lg:mx-5 lg:px-6">
              <dt className="text-muted">Entrées</dt>
              <dd className="k-track h-2"><span aria-hidden className="block h-full bg-chart-in transition-[width] duration-[var(--duration-present)] ease-[var(--ease-architect)]" style={{ width: `${(inflow / max) * 100}%` }} /></dd>
              <dd className="text-right font-medium text-navy tabular">{formatAmount(c.totals?.inflowMinor ?? 0, cur)}</dd>
              <dt className="text-muted">Sorties</dt>
              <dd className="k-track h-2"><span aria-hidden className="block h-full bg-chart-out transition-[width] duration-[var(--duration-present)] ease-[var(--ease-architect)]" style={{ width: `${(outflow / max) * 100}%` }} /></dd>
              <dd className="text-right font-medium text-navy tabular">{formatAmount(c.totals?.outflowMinor ?? 0, cur)}</dd>
            </dl>
            <p className="mt-3 text-xs text-muted">{plural(c.totals?.transactionCount ?? 0, "transaction importée", "transactions importées")}</p>
          </div>
        );
      })}
    </div>
  );
}
