"use client";
import { useQuery } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { FinancialMetric } from "@/components/finance/FinancialMetric";
import { Panel } from "@/components/ui/DataTable";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { Skeleton } from "@/components/ui/Skeleton";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { compact } from "@/lib/useUrlState";
import { plural } from "@/lib/formatting/plural";

export const FLOW_NATURE = "Somme des transactions importées correspondant aux filtres. Ce n'est pas un solde bancaire vérifié. Sans filtre de compte, relevés et livres internes sont additionnés : filtrez par compte pour lire un flux sans doublon.";

/** Imported flows per currency (never summed across currencies), with their nature stated. */
export function FlowSummaryPanel({ orgId, filter }: { orgId: string; filter: { from?: string; to?: string; accountId?: string; categoryId?: string; currency?: string } }) {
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
      <p className="mb-4 flex items-start gap-2 text-xs text-muted"><Info aria-hidden className="mt-px size-3.5 shrink-0" />{FLOW_NATURE}</p>
      {rows.length === 0 ? <p className="text-sm text-muted">Aucune transaction importée sur cette période.</p> : (
        <div className="flex flex-col gap-6">
          {rows.map((c) => (
            <div key={c.currency} className="grid gap-5 sm:grid-cols-[5rem_repeat(3,minmax(0,1fr))]">
              <p className="text-sm font-semibold text-navy">{c.currency}<span className="block text-xs font-normal text-muted">{plural(c.transactionCount ?? 0, "opération", "opérations")}</span></p>
              <FinancialMetric label="Entrées importées" amountMinor={c.creditsMinor ?? 0} currency={c.currency!} />
              <FinancialMetric label="Sorties importées" amountMinor={-(c.debitsMinor ?? 0)} currency={c.currency!} />
              <FinancialMetric label="Flux net" amountMinor={c.netFlowMinor ?? 0} currency={c.currency!} signed emphasis />
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
