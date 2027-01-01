"use client";
import { useQuery } from "@tanstack/react-query";
import { FinancialMetric } from "@/components/finance/FinancialMetric";
import { Provenance } from "@/components/finance/Provenance";
import { Panel } from "@/components/ui/DataTable";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { Skeleton } from "@/components/ui/Skeleton";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { compact } from "@/lib/useUrlState";
import { plural } from "@/lib/formatting/plural";

/**
 * Imported flows per currency (never summed across currencies), with their nature stated. `ignored` names the active
 * filters these totals do not follow (the API sums by period, account and category only), so they are never misread.
 */
export function FlowSummaryPanel({ orgId, filter, ignored = [] }: { orgId: string; ignored?: string[]; filter: { from?: string; to?: string; accountId?: string; categoryId?: string; currency?: string } }) {
  const q = useQuery({
    queryKey: keys.scoped(orgId, "transactions", "summary", filter),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/transactions/summary", { params: { path: { orgId }, query: compact(filter) } })),
    placeholderData: (p) => p,
  });
  if (q.isPending) return <Panel className="grid gap-6 p-5 sm:grid-cols-3"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></Panel>;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;
  const rows = q.data.byCurrency ?? [];
  return (
    <Panel className="p-5">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-muted">
        <Provenance kind="imported" className="text-navy" />
        <p>Une somme de relevés, pas un solde bancaire vérifié.{filter.accountId ? "" : " Relevés et livres internes sont additionnés : choisissez un compte pour lire un flux sans doublon."}</p>
      </div>
      {ignored.length > 0 ? <p className="mb-4 rounded-sm bg-info-soft px-3 py-2 text-xs text-info">Ces totaux couvrent la période, le compte et la catégorie choisis. Ils ne tiennent pas compte de : {ignored.join(", ")}.</p> : null}
      {rows.length === 0 ? <p className="text-sm text-muted">Aucune transaction importée sur cette période.</p> : (
        <div className="flex flex-col gap-6">
          {rows.map((c) => (
            <div key={c.currency} className="grid gap-x-5 gap-y-2 sm:grid-cols-[5rem_repeat(3,minmax(0,1fr))] sm:gap-y-5">
              <p className="text-sm font-semibold text-navy">{c.currency}<span className="block text-xs font-normal text-muted">{plural(c.transactionCount ?? 0, "opération", "opérations")}</span></p>
              <FinancialMetric label="Entrées importées" amountMinor={c.creditsMinor ?? 0} currency={c.currency!} compact />
              <FinancialMetric label="Sorties importées" amountMinor={-(c.debitsMinor ?? 0)} currency={c.currency!} compact />
              <FinancialMetric label="Flux net" amountMinor={c.netFlowMinor ?? 0} currency={c.currency!} signed emphasis compact />
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
