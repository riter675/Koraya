"use client";
import type { operations } from "@/lib/api/schema";
import { useQuery } from "@tanstack/react-query";
import { Download, Tags } from "lucide-react";
import { useState } from "react";
import { Amount } from "@/components/finance/Amount";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { FinancialPeriodSelector } from "@/components/finance/FinancialPeriodSelector";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { ReconciliationStatus } from "@/components/finance/ReconciliationStatus";
import { TransactionReference } from "@/components/finance/TransactionReference";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { DataTable, Panel } from "@/components/ui/DataTable";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { SelectField } from "@/components/ui/Field";
import { Filters } from "@/components/ui/Filters";
import { Pagination } from "@/components/ui/Pagination";
import { SearchForm } from "@/components/ui/SearchForm";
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
  const [exporting, setExporting] = useState(false);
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

  // The API totals and exports by period, account and category (and, for the file, reconciliation): name what they leave out.
  const ignoredByFile = [state.q && "la recherche", state.direction && "le sens", state.uncategorized && "« Sans catégorie »"].filter(Boolean) as string[];
  const ignoredByTotals = [...ignoredByFile, ...(state.reconciliation ? ["le rapprochement"] : [])];
  const activeFilters = [state.accountId, state.direction, state.reconciliation, state.categoryId || state.uncategorized].filter(Boolean).length;
  const narrowed = activeFilters > 0 || state.q !== "";
  const resetFilters = { accountId: null, direction: null, reconciliation: null, categoryId: null, uncategorized: null };

  async function exportCsv() {
    const qs = new URLSearchParams(compact({ ...period, accountId: state.accountId, categoryId: state.categoryId, reconciliation: state.reconciliation }) as Record<string, string>);
    setExporting(true);
    try { await downloadFile(`/api/v1/organizations/${orgId}/transactions/export?${qs}`, `transactions-${period.from}-${period.to}.csv`); }
    catch (e) { notify({ kind: "error", text: errorMessage(e), traceId: isApiError(e) ? e.traceId : undefined }); }
    finally { setExporting(false); }
  }

  const accountName = (id?: string) => accounts.data?.find((a) => a.id === id)?.name;
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Données financières" title="Transactions importées"
        description="Lignes issues de vos relevés importés. Vous pouvez les catégoriser, les référencer et les commenter ; leur montant et leur date d'origine ne sont jamais modifiés."
        actions={<>
          {permissions.has("CATEGORY_MANAGE") ? <Button variant="secondary" onClick={() => setCatOpen(true)}><Tags aria-hidden className="size-4" />Catégories</Button> : null}
          {permissions.has("TRANSACTION_EXPORT") && usePeriod ? <Button variant="secondary" loading={exporting} onClick={() => void exportCsv()}><Download aria-hidden className="size-4" />Exporter (CSV)</Button> : null}
        </>} />
      {permissions.has("TRANSACTION_EXPORT") && usePeriod && ignoredByFile.length > 0 ? <p className="-mt-4 mb-6 text-xs text-muted">Le fichier exporté couvre la période, le compte, la catégorie et le rapprochement choisis, sans tenir compte de : {ignoredByFile.join(", ")}.</p> : null}

      {state.importJobId ? (
        <p className="mb-4 flex flex-wrap items-center gap-2 rounded-sm bg-info-soft px-3 py-2 text-sm text-info">
          Transactions d&apos;un import <TransactionReference value={state.importJobId} label="Import" />
          <button type="button" className="k-hit font-medium underline" onClick={() => set({ importJobId: null })}>Afficher toutes les transactions</button>
        </p>
      ) : (
        <FinancialPeriodSelector className="mb-4" value={period} onChange={(p) => set({ from: p.from, to: p.to })} />
      )}

      <div className="mb-6">{usePeriod ? <FlowSummaryPanel orgId={orgId} ignored={ignoredByTotals} filter={compact({ ...period, accountId: state.accountId, categoryId: state.categoryId })} /> : null}</div>

      <SearchForm className="mb-4" placeholder="Libellé ou référence" value={state.q} onSearch={(q) => set({ q })} />
      <Filters active={activeFilters} onReset={() => set(resetFilters)}><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
        <SelectField label="Catégorie" value={state.uncategorized === "true" ? "__none" : state.categoryId}
          onChange={(e) => (e.target.value === "__none" ? set({ uncategorized: "true", categoryId: null }) : set({ categoryId: e.target.value, uncategorized: null }))}>
          <option value="">Toutes</option><option value="__none">Sans catégorie</option>
          {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectField>
      </div></Filters>

      <Panel>
        {q.isPending ? <TableSkeleton rows={10} cols={5} /> : q.isError ? <div className="p-4"><ErrorPanel error={q.error} onRetry={() => void q.refetch()} /></div> : (q.data.items ?? []).length === 0 ? (
          narrowed ? <ModularEmptyState title="Aucune transaction ne correspond" description="Aucune transaction importée ne correspond à cette recherche et à ces filtres sur la période."
            action={<Button variant="secondary" onClick={() => set({ ...resetFilters, q: null })}>Effacer la recherche et les filtres</Button>} />
            : <ModularEmptyState title="Aucune transaction" description="Aucune transaction importée sur cette période. Élargissez la période ou importez un relevé."
              action={permissions.has("IMPORT_CREATE") ? <ButtonLink href={`/app/${orgId}/imports/new`} variant="secondary">Importer un relevé</ButtonLink> : undefined} />
        ) : (
          <>
            <DataTable<Schemas["TransactionView"]> caption="Transactions importées" rows={q.data.items ?? []} rowKey={(t) => t.id!}
              onRowClick={(t) => setOpenId(t.id!)} rowAction="Détail :"
              columns={[
                { key: "desc", header: "Libellé", className: "max-md:w-full max-md:max-w-0", cell: (t) => <><span className="block max-w-[28rem] truncate font-medium text-navy" title={t.description}>{t.description}</span><span className="block truncate text-xs text-muted md:hidden"><span className="tabular">{formatDate(t.bookingDate)}</span> · {t.accountName ?? accountName(t.accountId)}</span><span className="block truncate text-xs text-muted md:hidden">{t.categoryName ?? "Sans catégorie"} · {t.reconciled ? "Rapprochée" : "Non rapprochée"}</span></> },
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
