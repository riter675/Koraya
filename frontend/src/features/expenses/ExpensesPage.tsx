"use client";
import { useQuery } from "@tanstack/react-query";
import { CheckCheck, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Provenance } from "@/components/finance/Provenance";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { Badge } from "@/components/ui/Badge";
import { DataTable, Panel } from "@/components/ui/DataTable";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { Filters } from "@/components/ui/Filters";
import { SelectField } from "@/components/ui/Field";
import { Pagination } from "@/components/ui/Pagination";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { formatDate } from "@/lib/formatting/dates";
import { formatMoney } from "@/lib/formatting/money";
import { EXPENSE_STATUS, statusOf } from "@/lib/formatting/status";
import { compact, useUrlState } from "@/lib/useUrlState";
import { cx } from "@/lib/cx";
import { useSupplierOptions } from "./queries";

const FILTERS = ["status", "supplierId", "mine"] as const;
type Status = NonNullable<Schemas["ExpenseView"]["status"]>;

export function ExpensesPage() {
  const { orgId, permissions } = useOrganization();
  const router = useRouter();
  const { state, set, page } = useUrlState(FILTERS);
  const suppliers = useSupplierOptions(orgId);
  const q = useQuery({
    queryKey: keys.scoped(orgId, "expenses", state, page),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/expenses", { params: { path: { orgId }, query: {
      ...compact({ supplierId: state.supplierId }), status: (state.status || undefined) as Status | undefined, mine: state.mine === "true" ? true : undefined, page, size: 25,
    } } })),
    placeholderData: (p) => p,
  });
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Dépenses" title="Dépenses"
        description="Déclaration, approbation par une autre personne, puis enregistrement du paiement. KORAYA n'exécute aucun paiement : il en garde la trace et, si possible, la preuve dans un relevé importé."
        actions={permissions.has("EXPENSE_CREATE") ? <ButtonLink href={`/app/${orgId}/expenses/new`}><Plus aria-hidden className="size-4" />Nouvelle dépense</ButtonLink> : null} />
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
        {permissions.has("EXPENSE_APPROVE") ? (
          <Button size="sm" variant="secondary" aria-pressed={state.status === "SUBMITTED"}
            className={cx("self-start md:order-last md:h-10 md:self-auto", state.status === "SUBMITTED" && "border-forest bg-forest-soft text-link")}
            onClick={() => set(state.status === "SUBMITTED" ? { status: null } : { status: "SUBMITTED", mine: null })}>
            <CheckCheck aria-hidden className="size-4" />À approuver
          </Button>
        ) : null}
        <Filters className="min-w-0" active={FILTERS.filter((k) => state[k]).length} onReset={() => set({ status: null, supplierId: null, mine: null })}><div className="grid gap-3 sm:flex sm:flex-wrap sm:items-end">
        <SelectField label="Statut" className="sm:w-56" value={state.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Tous</option>
          {Object.entries(EXPENSE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </SelectField>
        <SelectField label="Fournisseur" className="sm:w-64" value={state.supplierId} onChange={(e) => set({ supplierId: e.target.value })}>
          <option value="">Tous</option>
          {suppliers.data?.items?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </SelectField>
        <label className="flex h-11 items-center gap-2 text-sm lg:h-10">
          <input type="checkbox" className="size-4 accent-forest" checked={state.mine === "true"} onChange={(e) => set({ mine: e.target.checked ? "true" : null })} />
          Mes dépenses uniquement
        </label></div></Filters>
      </div>
      <p className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted"><Provenance kind="declared" className="text-navy" />Montants saisis par votre équipe, distincts des débits lus dans vos relevés.</p>
      <Panel>
        {q.isPending ? <TableSkeleton /> : q.isError ? <div className="p-4"><ErrorPanel error={q.error} onRetry={() => void q.refetch()} /></div> : (q.data.items ?? []).length === 0 ? (
          (state.status || state.supplierId || state.mine) ? (
            <ModularEmptyState title="Aucune dépense ne correspond à ces filtres" description="Modifiez ou retirez les filtres pour voir les autres dépenses."
              action={<Button variant="secondary" onClick={() => set({ status: null, supplierId: null, mine: null })}>Retirer les filtres</Button>} />
          ) : (
            <ModularEmptyState title="Aucune dépense pour l'instant" description="Déclarez une dépense : une autre personne l'approuve, puis le paiement est enregistré. Chaque étape reste tracée."
              action={permissions.has("EXPENSE_CREATE") ? <ButtonLink href={`/app/${orgId}/expenses/new`} variant="secondary"><Plus aria-hidden className="size-4" />Déclarer une dépense</ButtonLink> : undefined} />
          )
        ) : (
          <>
            <DataTable<Schemas["ExpenseView"]> caption="Dépenses" rows={q.data.items ?? []} rowKey={(x) => x.id!}
              onRowClick={(x) => router.push(`/app/${orgId}/expenses/${x.id}`)} rowAction="Ouvrir la dépense"
              columns={[
                { key: "desc", header: "Description", cell: (x) => <><span className="block max-w-[26rem] truncate font-medium text-navy">{x.description}</span><span className="tabular text-xs text-muted md:hidden">{formatDate(x.expenseDate)}{x.supplierName ? ` · ${x.supplierName}` : ""}</span><span className="mt-1 block md:hidden"><StatusBadge status={x.status} /></span></> },
                { key: "supplier", header: "Fournisseur", secondary: true, cell: (x) => x.supplierName ?? <span className="text-muted">Aucun</span> },
                { key: "date", header: "Date", secondary: true, cell: (x) => <span className="tabular">{formatDate(x.expenseDate)}</span> },
                { key: "status", header: "Statut", secondary: true, cell: (x) => <StatusBadge status={x.status} /> },
                { key: "amount", header: "Montant", align: "right", cell: (x) => <span className="font-medium">{formatMoney(x.amountMinor ?? 0, x.currency ?? "XOF")}</span> },
              ]} />
            <Pagination page={q.data.page ?? 0} totalPages={q.data.totalPages ?? 0} totalItems={q.data.totalItems ?? 0} size={q.data.size ?? 25} onPage={(p) => set({ page: p })} />
          </>
        )}
      </Panel>
    </>
  );
}

function StatusBadge({ status }: { status?: string }) {
  const s = statusOf(EXPENSE_STATUS, status);
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
