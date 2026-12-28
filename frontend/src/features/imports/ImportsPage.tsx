"use client";
import { useQuery } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ImportProgress } from "@/components/finance/ImportProgress";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { DataTable, Panel } from "@/components/ui/DataTable";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { SelectField } from "@/components/ui/Field";
import { Pagination } from "@/components/ui/Pagination";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useAccounts } from "@/features/financial-data/queries";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { formatDateTime } from "@/lib/formatting/dates";
import { IMPORT_STATUS } from "@/lib/formatting/status";
import { compact, useUrlState } from "@/lib/useUrlState";

const FILTERS = ["accountId", "status"] as const;
const RUNNING = new Set(["PENDING", "PROCESSING"]);

export function ImportsPage() {
  const { orgId, permissions } = useOrganization();
  const router = useRouter();
  const { state, set, page } = useUrlState(FILTERS);
  const accounts = useAccounts(orgId);
  const q = useQuery({
    queryKey: keys.scoped(orgId, "imports", state, page),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/imports", { params: { path: { orgId }, query: { ...compact(state), page, size: 25 } } })),
    placeholderData: (p) => p,
    // Keep the list current while jobs are being processed by the backend worker.
    refetchInterval: (query) => (query.state.data?.items?.some((j) => RUNNING.has(j.status ?? "")) ? 3000 : false),
  });
  const accountName = (id?: string) => accounts.data?.find((a) => a.id === id)?.name ?? "Compte inconnu";

  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Données financières" title="Imports de relevés"
        description="Fichiers CSV ou XLSX exportés de vos banques et opérateurs. Chaque ligne est contrôlée ; les doublons sont écartés automatiquement."
        actions={permissions.has("IMPORT_CREATE") ? <Link href={`/app/${orgId}/imports/new`} className="inline-flex min-h-11 items-center gap-2 rounded-action bg-forest px-5 shadow-action text-sm font-medium text-on-forest hover:bg-forest-hover"><FileUp aria-hidden className="size-4" />Importer un relevé</Link> : null} />
      <div className="mb-4 flex flex-wrap gap-3">
        <SelectField label="Compte" className="w-64" value={state.accountId} onChange={(e) => set({ accountId: e.target.value })}>
          <option value="">Tous les comptes</option>
          {accounts.data?.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
        </SelectField>
        <SelectField label="Statut" className="w-56" value={state.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Tous les statuts</option>
          {Object.entries(IMPORT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </SelectField>
      </div>
      <Panel>
        {q.isPending ? <TableSkeleton /> : q.isError ? <div className="p-4"><ErrorPanel error={q.error} onRetry={() => void q.refetch()} /></div> : (q.data.items ?? []).length === 0 ? (
          <ModularEmptyState title="Aucun import" description={state.accountId || state.status ? "Aucun import ne correspond à ces filtres." : "Importez un premier relevé pour voir vos transactions."} />
        ) : (
          <>
            <DataTable<Schemas["ImportJobView"]>
              caption="Imports de relevés" rows={q.data.items ?? []} rowKey={(j) => j.id!}
              onRowClick={(j) => router.push(`/app/${orgId}/imports/${j.id}`)} rowLabel={(j) => `Ouvrir l'import ${j.fileName}`}
              columns={[
                { key: "file", header: "Fichier", cell: (j) => <span className="font-medium text-navy">{j.fileName}</span> },
                { key: "account", header: "Compte", cell: (j) => accountName(j.accountId), secondary: true },
                { key: "status", header: "Résultat", cell: (j) => <div className="min-w-56"><ImportProgress job={j} /></div> },
                { key: "date", header: "Importé le", cell: (j) => <span className="tabular text-muted">{formatDateTime(j.createdAt)}</span>, secondary: true },
              ]}
            />
            <Pagination page={q.data.page ?? 0} totalPages={q.data.totalPages ?? 0} totalItems={q.data.totalItems ?? 0} size={q.data.size ?? 25} onPage={(p) => set({ page: p })} />
          </>
        )}
      </Panel>
    </>
  );
}
