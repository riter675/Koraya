"use client";
import type { operations } from "@/lib/api/schema";
import { useQuery } from "@tanstack/react-query";
import { Download, Search, Tags } from "lucide-react";
import { useState } from "react";
import { Amount } from "@/components/finance/Amount";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { FinancialPeriodSelector } from "@/components/finance/FinancialPeriodSelector";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { ReconciliationStatus } from "@/components/finance/ReconciliationStatus";
import { TransactionReference } from "@/components/finance/TransactionReference";
import { Button } from "@/components/ui/Button";
import { DataTable, Panel } from "@/components/ui/DataTable";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { Pagination } from "@/components/ui/Pagination";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useAccounts, useCategories } from "@/features/financial-data/queries";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, downloadFile, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { errorMessage } from "@/lib/errors/messages";
import { isApiError } from "@/lib/errors/api-error";
import { formatDate, presetPeriod } from "@/lib/formatting/dates";
import { compact, useUrlState } from "@/lib/useUrlState";
import { CategoriesDialog } from "./CategoriesDialog";
import { FlowSummaryPanel } from "./FlowSummaryPanel";
import { TransactionDetailDialog } from "./TransactionDetailDialog";

const FILTERS = ["from", "to", "accountId", "categoryId", "direction", "reconciliation", "q", "importJobId", "uncategorized"] as const;

type TxQuery = NonNullable<operations["list_2"]["parameters"]["query"]>;

export function TransactionsPage() {
  const { orgId, permissions } = useOrganization();
  const notify = useToast();
  const { state, set, page } = useUrlState(FILTERS);
  const accounts = useAccounts(orgId);
  const categories = useCategories(orgId);
  const [search, setSearch] = useState(state.q);
  const [openId, setOpenId] = useState<string | null>(null);
  const [catOpen, setCatOpen] = useState(false);
  const period = { from: state.from || presetPeriod("month").from, to: state.to || presetPeriod("month").to };
  const usePeriod = !state.importJobId; // an import's transactions are shown whatever their dates

  const oneOf = <T extends string>(v: string, allowed: readonly T[]): T | undefined => (allowed as readonly string[]).includes(v) ? (v as T) : undefined;
  const query: TxQuery = {
    ...(usePeriod ? period : {}),
    accountId: state.accountId || undefined, categoryId: state.categoryId || undefined, importJobId: state.importJobId || undefined,
    direction: oneOf(state.direction, ["CREDIT", "DEBIT"] as const),
    reconciliation: oneOf(state.reconciliation, ["RECONCILED", "UNRECONCILED"] as const),
    q: state.q || undefined, uncategorized: state.uncategorized === "true" ? true : undefined,
  };
  const q = useQuery({
    queryKey: keys.scoped(orgId, "transactions", "list", query, page),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/transactions", { params: { path: { orgId }, query: { ...query, page, size: 50 } } })),
    placeholderData: (p) => p,
  });

  async function exportCsv() {
    const qs = new URLSearchParams(compact({ ...period, accountId: state.accountId, categoryId: state.categoryId, reconciliation: state.reconciliation }) as Record<string, string>);
    try { await downloadFile(`/api/v1/organizations/${orgId}/transactions/export?${qs}`, `transactions-${period.from}-${period.to}.csv`); }
    catch (e) { notify({ kind: "error", text: errorMessage(e), traceId: isApiError(e) ? e.traceId : undefined }); }
  }

  const accountName = (id?: string) => accounts.data?.find((a) => a.id === id)?.name;
  return (
    <>
      <ArchitecturalSectionHeader index="D3" eyebrow="Données financières" title="Transactions importées"
        description="Lignes issues de vos relevés importés. Vous pouvez les catégoriser, les référencer et les commenter ; leur montant et leur date d'origine ne sont jamais modifiés."
        actions={<>
          {permissions.has("CATEGORY_MANAGE") ? <Button variant="secondary" onClick={() => setCatOpen(true)}><Tags aria-hidden className="size-4" />Catégories</Button> : null}
          {permissions.has("TRANSACTION_EXPORT") ? <Button variant="secondary" onClick={() => void exportCsv()}><Download aria-hidden className="size-4" />Exporter (CSV)</Button> : null}
        </>} />

      {state.importJobId ? (
        <p className="mb-4 flex flex-wrap items-center gap-2 rounded-sm bg-info-soft px-3 py-2 text-sm text-info">
          Transactions d&apos;un import <TransactionReference value={state.importJobId} label="Import" />
          <button type="button" className="font-medium underline" onClick={() => set({ importJobId: null })}>Afficher toutes les transactions</button>
        </p>
      ) : (
        <FinancialPeriodSelector className="mb-4" value={period} onChange={(p) => set({ from: p.from, to: p.to })} />
      )}

      <div className="mb-6">{usePeriod ? <FlowSummaryPanel orgId={orgId} filter={compact({ ...period, accountId: state.accountId, categoryId: state.categoryId })} /> : null}</div>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <form className="lg:col-span-2" role="search" onSubmit={(e) => { e.preventDefault(); set({ q: search.trim() }); }}>
          <TextField label="Rechercher" placeholder="Libellé ou référence" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="submit" className="sr-only"><Search aria-hidden />Rechercher</button>
        </form>
        <SelectField label="Compte" value={state.accountId} onChange={(e) => set({ accountId: e.target.value })}>
          <option value="">Tous</option>
          {accounts.data?.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
        </SelectField>
        <SelectField label="Sens" value={state.direction} onChange={(e) => set({ direction: e.target.value })}>
          <option value="">Entrées et sorties</option><option value="CREDIT">Entrées</option><option value="DEBIT">Sorties</option>
        </SelectField>
        <SelectField label="Rapprochement" value={state.reconciliation} onChange={(e) => set({ reconciliation: e.target.value })}>
          <option value="">Tous</option><option value="RECONCILED">Rapprochées</option><option value="UNRECONCILED">Non rapprochées</option>
        </SelectField>
        <SelectField label="Catégorie" className="lg:col-span-2" value={state.uncategorized === "true" ? "__none" : state.categoryId}
          onChange={(e) => (e.target.value === "__none" ? set({ uncategorized: "true", categoryId: null }) : set({ categoryId: e.target.value, uncategorized: null }))}>
          <option value="">Toutes</option><option value="__none">Sans catégorie</option>
          {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectField>
      </div>

      <Panel>
        {q.isPending ? <TableSkeleton rows={10} cols={5} /> : q.isError ? <div className="p-4"><ErrorPanel error={q.error} onRetry={() => void q.refetch()} /></div> : (q.data.items ?? []).length === 0 ? (
          <ModularEmptyState title="Aucune transaction" description="Aucune transaction importée ne correspond à ces critères. Élargissez la période ou importez un relevé." />
        ) : (
          <>
            <DataTable<Schemas["TransactionView"]> caption="Transactions importées" rows={q.data.items ?? []} rowKey={(t) => t.id!}
              onRowClick={(t) => setOpenId(t.id!)} rowLabel={(t) => `Détail : ${t.description}`}
              columns={[
                { key: "desc", header: "Libellé", cell: (t) => <><span className="block max-w-[28rem] truncate font-medium text-navy" title={t.description}>{t.description}</span><span className="tabular text-xs text-muted md:hidden">{formatDate(t.bookingDate)}</span></> },
                { key: "date", header: "Date", secondary: true, cell: (t) => <span className="tabular whitespace-nowrap">{formatDate(t.bookingDate)}</span> },
                { key: "account", header: "Compte", secondary: true, cell: (t) => <span className="text-muted">{t.accountName ?? accountName(t.accountId)}</span> },
                { key: "cat", header: "Catégorie", secondary: true, cell: (t) => t.categoryName ?? <span className="text-muted">Sans catégorie</span> },
                { key: "rec", header: "État", secondary: true, cell: (t) => <ReconciliationStatus reconciled={Boolean(t.reconciled)} /> },
                { key: "amount", header: "Montant", align: "right", cell: (t) => <Amount amountMinor={t.amountMinor} currency={t.currency} /> },
              ]} />
            <Pagination page={q.data.page ?? 0} totalPages={q.data.totalPages ?? 0} totalItems={q.data.totalItems ?? 0} size={q.data.size ?? 50} onPage={(p) => set({ page: p })} />
          </>
        )}
      </Panel>
      <TransactionDetailDialog orgId={orgId} id={openId} onClose={() => setOpenId(null)} />
      <CategoriesDialog orgId={orgId} open={catOpen} onClose={() => setCatOpen(false)} />
    </>
  );
}
