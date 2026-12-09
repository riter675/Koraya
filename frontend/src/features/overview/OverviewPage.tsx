"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { Badge } from "@/components/ui/Badge";
import { Panel } from "@/components/ui/DataTable";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAccounts } from "@/features/financial-data/queries";
import { useOrganization } from "@/features/organizations/useOrganization";
import { FinancialMetric } from "@/components/finance/FinancialMetric";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { formatRelative, presetPeriod } from "@/lib/formatting/dates";
import { IMPORT_STATUS, statusOf } from "@/lib/formatting/status";

/** A count that leads to the place where the work is done. Counts come from the API's totalItems, never estimated. */
function WorkItem({ href, label, count, loading, hint }: { href: string; label: string; count?: number; loading: boolean; hint: string }) {
  return (
    <Link href={href} className="group flex flex-col gap-1 border-l-2 border-silver py-1 pl-4 hover:border-electric">
      <span className="text-xs text-muted">{label}</span>
      {loading ? <Skeleton className="h-8 w-12" /> : <span className="font-display text-3xl font-bold text-navy tabular">{(count ?? 0).toLocaleString("fr-FR")}</span>}
      <span className="inline-flex items-center gap-1 text-xs text-electric-ink">{hint}<ArrowRight aria-hidden className="size-3 transition-transform group-hover:translate-x-0.5" /></span>
    </Link>
  );
}

function useCount(enabled: boolean, key: readonly unknown[], fn: () => Promise<{ totalItems?: number }>) {
  return useQuery({ queryKey: key, enabled, queryFn: fn, select: (r) => r.totalItems ?? 0 });
}

export function OverviewPage() {
  const { orgId, permissions, org: organization } = useOrganization();
  const base = `/app/${orgId}`;
  const month = presetPeriod("month");
  const can = (p: Parameters<typeof permissions.has>[0]) => permissions.has(p);
  const proposals = useCount(can("RECONCILIATION_READ"), keys.scoped(orgId, "reconciliation", "matches", "PROPOSED", "count"),
    () => unwrap(api.GET("/api/v1/organizations/{orgId}/reconciliation/matches", { params: { path: { orgId }, query: { status: "PROPOSED", size: 1 } } })));
  const exceptions = useCount(can("RECONCILIATION_READ"), keys.scoped(orgId, "reconciliation", "exceptions", "OPEN", "count"),
    () => unwrap(api.GET("/api/v1/organizations/{orgId}/reconciliation/exceptions", { params: { path: { orgId }, query: { status: "OPEN", size: 1 } } })));
  const submitted = useCount(can("EXPENSE_READ"), keys.scoped(orgId, "expenses", "SUBMITTED", "count"),
    () => unwrap(api.GET("/api/v1/organizations/{orgId}/expenses", { params: { path: { orgId }, query: { status: "SUBMITTED", size: 1 } } })));
  const toPay = useCount(can("EXPENSE_READ"), keys.scoped(orgId, "expenses", "APPROVED", "count"),
    () => unwrap(api.GET("/api/v1/organizations/{orgId}/expenses", { params: { path: { orgId }, query: { status: "APPROVED", size: 1 } } })));
  const accounts = useAccounts(orgId);
  const imports = useQuery({
    queryKey: keys.scoped(orgId, "imports", "recent"),
    enabled: can("IMPORT_READ"),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/imports", { params: { path: { orgId }, query: { page: 0, size: 5 } } })),
  });

  const work: ReactNode[] = [];
  if (can("RECONCILIATION_READ")) {
    work.push(<WorkItem key="p" href={`${base}/reconciliation?tab=proposed`} label="Rapprochements à valider" count={proposals.data} loading={proposals.isPending} hint="Valider" />);
    work.push(<WorkItem key="e" href={`${base}/reconciliation?tab=exceptions`} label="Exceptions ouvertes" count={exceptions.data} loading={exceptions.isPending} hint="Traiter" />);
  }
  if (can("EXPENSE_READ")) {
    work.push(<WorkItem key="s" href={`${base}/expenses?status=SUBMITTED`} label="Dépenses à approuver" count={submitted.data} loading={submitted.isPending} hint="Examiner" />);
    work.push(<WorkItem key="a" href={`${base}/expenses?status=APPROVED`} label="Paiements à enregistrer" count={toPay.data} loading={toPay.isPending} hint="Enregistrer" />);
  }

  return (
    <>
      <ArchitecturalSectionHeader index="00" eyebrow="Vue d'ensemble" title={organization?.tradeName || organization?.legalName || "Organisation"}
        description="Ce qui demande votre attention, et les flux importés du mois en cours." />
      {work.length > 0 ? <Panel className="mb-6 grid gap-6 p-5 sm:grid-cols-2 lg:grid-cols-4">{work}</Panel> : null}
      {can("TRANSACTION_READ") ? (
        <section aria-labelledby="flows" className="mb-6">
          <h2 id="flows" className="mb-3 font-display text-lg font-bold text-navy">Flux importés · mois en cours</h2>
          <p className="mb-3 text-xs text-muted">Relevés bancaires et opérateurs uniquement (les livres internes sont exclus pour ne pas compter deux fois les mêmes flux). Ce n&apos;est pas un solde bancaire vérifié.</p>
          <MonthFlows orgId={orgId} from={month.from} to={month.to} />
        </section>
      ) : null}
      {can("IMPORT_READ") ? (
        <section aria-labelledby="imports">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="imports" className="font-display text-lg font-bold text-navy">Derniers imports</h2>
            <Link href={`${base}/imports`} className="text-sm text-electric-ink hover:underline">Tous les imports</Link>
          </div>
          <Panel>
            {imports.isPending ? <div className="p-4"><Skeleton className="h-20" /></div> : (imports.data?.items ?? []).length === 0 ? (
              <ModularEmptyState title="Aucun import" description="Importez un relevé bancaire ou mobile money pour commencer." />
            ) : (
              <ul className="divide-y divide-line">
                {imports.data!.items!.map((i) => {
                  const s = statusOf(IMPORT_STATUS, i.status);
                  return (
                    <li key={i.id}>
                      <Link href={`${base}/imports/${i.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-ice">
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
    </>
  );
}

/** Month totals from the cash-flow report, which excludes internal books by default. One row per currency. */
function MonthFlows({ orgId, from, to }: { orgId: string; from: string; to: string }) {
  const q = useQuery({
    queryKey: keys.scoped(orgId, "reports", "cash-flow", { from, to, granularity: "MONTH", overview: true }),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/reports/cash-flow", { params: { path: { orgId }, query: { from, to, granularity: "MONTH" } } })),
  });
  if (q.isPending) return <Panel className="p-5"><Skeleton className="h-16" /></Panel>;
  if (q.isError || (q.data.currencies ?? []).length === 0) {
    return <Panel><ModularEmptyState title="Aucun flux importé ce mois-ci" description="Les entrées et sorties apparaîtront après l'import d'un relevé." /></Panel>;
  }
  return (
    <div className="flex flex-col gap-4">
      {q.data.currencies!.map((c) => (
        <Panel key={c.currency} className="grid gap-4 p-5 sm:grid-cols-4">
          <FinancialMetric label={`Entrées · ${c.currency}`} amountMinor={c.totals?.inflowMinor ?? 0} currency={c.currency!} />
          <FinancialMetric label="Sorties" amountMinor={c.totals?.outflowMinor ?? 0} currency={c.currency!} />
          <FinancialMetric label="Flux net" amountMinor={c.totals?.netMinor ?? 0} currency={c.currency!} signed emphasis />
          <FinancialMetric label="Transactions" value={(c.totals?.transactionCount ?? 0).toLocaleString("fr-FR")} />
        </Panel>
      ))}
    </div>
  );
}
