"use client";
import { useQuery } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ImportProgress } from "@/components/finance/ImportProgress";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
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
import { IMPORT_STATUS, statusOf } from "@/lib/formatting/status";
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
        actions={permissions.has("IMPORT_CREATE") ? <ButtonLink href={`/app/${orgId}/imports/new`}><FileUp aria-hidden className="size-4" />Importer un relevé</ButtonLink> : null} />
      <div className="mb-4 grid gap-3 sm:flex sm:flex-wrap">
        <SelectField label="Compte" className="sm:w-64" value={state.accountId} onChange={(e) => set({ accountId: e.target.value })}>
          <option value="">Tous les comptes</option>
          {accounts.data?.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
        </SelectField>
        <SelectField label="Statut" className="sm:w-56" value={state.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Tous les statuts</option>
          {Object.entries(IMPORT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </SelectField>
      </div>
      <Panel>
        {q.isPending ? <TableSkeleton /> : q.isError ? <div className="p-4"><ErrorPanel error={q.error} onRetry={() => void q.refetch()} /></div> : (q.data.items ?? []).length === 0 ? (
          state.accountId || state.status
            ? <ModularEmptyState title="Aucun import ne correspond" description="Aucun import ne correspond à ces filtres."
                action={<Button variant="secondary" onClick={() => set({ accountId: null, status: null })}>Effacer les filtres</Button>} />
            : <ModularEmptyState title="Aucun import" description="Importez un premier relevé pour voir vos transactions."
                action={permissions.has("IMPORT_CREATE") ? <ButtonLink href={`/app/${orgId}/imports/new`} variant="secondary">Importer un relevé</ButtonLink> : undefined} />
        ) : (
          <>
            <DataTable<Schemas["ImportJobView"]>
              caption="Imports de relevés" rows={q.data.items ?? []} rowKey={(j) => j.id!}
              onRowClick={(j) => router.push(`/app/${orgId}/imports/${j.id}`)} rowAction="Ouvrir l'import"
              columns={[
                { key: "file", header: "Fichier", className: "max-md:w-full max-md:max-w-0", cell: (j) => <><span className="block truncate font-medium text-navy" title={j.fileName}>{j.fileName}</span><span className="block truncate text-xs text-muted md:hidden">{accountName(j.accountId)}</span><span className="block truncate text-xs text-muted tabular md:hidden">{formatDateTime(j.createdAt)}</span></> },
                { key: "account", header: "Compte", cell: (j) => accountName(j.accountId), secondary: true },
                { key: "status", header: "Résultat", cell: (j) => <><span className="md:hidden"><Badge tone={statusOf(IMPORT_STATUS, j.status).tone}>{statusOf(IMPORT_STATUS, j.status).label}</Badge></span><div className="min-w-56 max-md:hidden"><ImportProgress job={j} /></div></> },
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
