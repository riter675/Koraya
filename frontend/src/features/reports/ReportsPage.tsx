"use client";
import { useQuery } from "@tanstack/react-query";
import { Download, Info } from "lucide-react";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { FinancialMetric } from "@/components/finance/FinancialMetric";
import { FinancialPeriodSelector } from "@/components/finance/FinancialPeriodSelector";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { Provenance, type ProvenanceKind } from "@/components/finance/Provenance";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Panel } from "@/components/ui/DataTable";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { SelectField } from "@/components/ui/Field";
import { Filters as FilterBar } from "@/components/ui/Filters";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";
import { useAccounts } from "@/features/financial-data/queries";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, downloadFile, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { cx } from "@/lib/cx";
import { errorMessage } from "@/lib/errors/messages";
import { formatDate, formatDateTime, presetPeriod, type Period } from "@/lib/formatting/dates";
import { formatMoney, minorDigits } from "@/lib/formatting/money";
import { useUrlState } from "@/lib/useUrlState";
import { plural } from "@/lib/formatting/plural";

const REPORTS = [
  { key: "cash-flow", label: "Flux importés" },
  { key: "expenses-by-category", label: "Dépenses par catégorie" },
  { key: "revenue-by-category", label: "Revenus par catégorie" },
  { key: "reconciliation", label: "Rapprochement" },
] as const;
type ReportKey = (typeof REPORTS)[number]["key"];

/** The backend states what each figure is; the UI says it in words and never calls it a balance. */
const NATURE: Record<string, string> = {
  IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE: "Somme des transactions importées. Ce n'est pas un solde bancaire vérifié.",
  RECORDED_EXPENSES_NOT_AUDITED: "Dépenses enregistrées et approuvées dans KORAYA, non auditées.",
  RECONCILIATION_STATE_AT_GENERATION_TIME: "État du rapprochement au moment de la génération du rapport.",
};

const PROVENANCE: Record<string, ProvenanceKind> = { IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE: "imported", RECORDED_EXPENSES_NOT_AUDITED: "declared" };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Filters = { period: Period; accountId: string; includeInternalBooks: boolean; granularity: "DAY" | "WEEK" | "MONTH"; basis: "IMPORTED_DEBITS" | "APPROVED_EXPENSES" };

/** Axis labels only: plotted values are approximations; every exact figure comes from formatMoney on minor units. */
function axisValue(minor: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 }).format(minor / 10 ** minorDigits(currency));
}

export function ReportsPage() {
  const { orgId, permissions } = useOrganization();
  const accounts = useAccounts(orgId);
  const notify = useToast();
  const { state, set } = useUrlState(["report", "from", "to", "accountId", "granularity", "basis", "books"] as const);
  const report = (REPORTS.some((r) => r.key === state.report) ? state.report : "cash-flow") as ReportKey;
  // In the URL like every other list: a report can be reloaded, shared and found again with the back button.
  const quarter = presetPeriod("quarter");
  const f: Filters = {
    period: { from: DAY.test(state.from) ? state.from : quarter.from, to: DAY.test(state.to) ? state.to : quarter.to },
    accountId: state.accountId, includeInternalBooks: state.books === "true",
    granularity: state.granularity === "DAY" || state.granularity === "WEEK" ? state.granularity : "MONTH",
    basis: state.basis === "APPROVED_EXPENSES" ? "APPROVED_EXPENSES" : "IMPORTED_DEBITS",
  };
  const active = [f.accountId, report !== "reconciliation" && f.includeInternalBooks, report === "expenses-by-category" && f.basis !== "IMPORTED_DEBITS", report === "cash-flow" && f.granularity !== "MONTH"].filter(Boolean).length;
  const [exporting, setExporting] = useState<string | null>(null);

  const query: Q = {
    from: f.period.from, to: f.period.to, accountId: f.accountId || undefined,
    ...(report !== "reconciliation" ? { includeInternalBooks: f.includeInternalBooks } : {}),
    ...(report === "cash-flow" ? { granularity: f.granularity } : {}),
    ...(report === "expenses-by-category" ? { basis: f.basis } : {}),
  };

  async function exportAs(format: "CSV" | "XLSX") {
    setExporting(format);
    try {
      const qs = new URLSearchParams(Object.entries({ ...query, format }).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
      await downloadFile(`/api/v1/organizations/${orgId}/reports/${report}/export?${qs}`, `koraya-${report}-${f.period.from}-${f.period.to}.${format.toLowerCase()}`);
    } catch (e) { notify({ kind: "error", text: errorMessage(e) }); } finally { setExporting(null); }
  }

  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Analyse" title="Rapports"
        description="Synthèses calculées à partir des données importées et enregistrées. Chaque devise est présentée séparément : aucun montant n'est converti ni additionné entre devises."
        actions={permissions.has("REPORT_EXPORT") ? <>
          <Button variant="secondary" loading={exporting === "CSV"} onClick={() => void exportAs("CSV")}><Download aria-hidden className="size-4" />CSV</Button>
          <Button variant="secondary" loading={exporting === "XLSX"} onClick={() => void exportAs("XLSX")}><Download aria-hidden className="size-4" />Excel</Button>
        </> : null} />
      <Tabs tabs={REPORTS} value={report} onChange={(k) => set({ report: k })} label="Rapports" idPrefix="report" />
      <FinancialPeriodSelector className="mb-4" value={f.period} onChange={(p) => set({ from: p.from, to: p.to })} />
      <FilterBar active={active} onReset={() => set({ accountId: null, granularity: null, basis: null, books: null })}><div className="grid gap-4 sm:flex sm:flex-wrap sm:items-end">
        <SelectField label="Compte" className="sm:w-60" value={f.accountId} onChange={(e) => set({ accountId: e.target.value })}>
          <option value="">Tous les comptes</option>
          {accounts.data?.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
        </SelectField>
        {report === "cash-flow" ? (
          <SelectField label="Regroupement" className="sm:w-40" value={f.granularity} onChange={(e) => set({ granularity: e.target.value === "MONTH" ? null : e.target.value })}>
            <option value="DAY">Jour</option><option value="WEEK">Semaine</option><option value="MONTH">Mois</option>
          </SelectField>
        ) : null}
        {report === "expenses-by-category" ? (
          <SelectField label="Base" className="sm:w-64" value={f.basis} onChange={(e) => set({ basis: e.target.value === "IMPORTED_DEBITS" ? null : e.target.value })}>
            <option value="IMPORTED_DEBITS">Débits importés</option><option value="APPROVED_EXPENSES">Dépenses approuvées</option>
          </SelectField>
        ) : null}
        {report !== "reconciliation" ? (
          <label className="flex h-11 items-center gap-2 text-sm lg:h-10">
            <input type="checkbox" className="size-4 accent-forest" checked={f.includeInternalBooks} onChange={(e) => set({ books: e.target.checked ? "true" : null })} />
            Inclure les livres internes
          </label>
        ) : null}
      </div></FilterBar>
      <div id="report-panel" role="tabpanel" aria-labelledby={`report-tab-${report}`}>
        {report === "cash-flow" ? <CashFlow orgId={orgId} query={query} /> : null}
        {report === "expenses-by-category" ? <Breakdown orgId={orgId} kind="expenses-by-category" query={query} /> : null}
        {report === "revenue-by-category" ? <Breakdown orgId={orgId} kind="revenue-by-category" query={query} /> : null}
        {report === "reconciliation" ? <Reconciliation orgId={orgId} query={query} /> : null}
      </div>
    </>
  );
}

function Nature({ nature, generatedAt }: { nature?: string; generatedAt?: string }) {
  return (
    <p className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted">
      {PROVENANCE[nature ?? ""] ? <Provenance kind={PROVENANCE[nature ?? ""]!} className="text-navy" /> : <Info aria-hidden className="size-3.5 shrink-0 self-center" />}
      <span>{NATURE[nature ?? ""] ?? nature}{generatedAt ? ` Généré le ${formatDateTime(generatedAt)}.` : ""}</span>
    </p>
  );
}

function ViewToggle({ table, currency, onChange }: { table: boolean; currency: string; onChange: (t: boolean) => void }) {
  return (
    <div className="inline-flex gap-1 rounded-md bg-ivory p-1 text-sm" role="group" aria-label={`Présentation des flux en ${currency}`}>
      <button type="button" aria-pressed={!table} onClick={() => onChange(false)} className={cx("min-h-11 rounded-sm px-3 lg:min-h-9", !table ? "bg-strong font-bold text-on-strong" : "text-muted hover:text-navy")}>Graphique</button>
      <button type="button" aria-pressed={table} onClick={() => onChange(true)} className={cx("min-h-11 rounded-sm px-3 lg:min-h-9", table ? "bg-strong font-bold text-on-strong" : "text-muted hover:text-navy")}>Tableau</button>
    </div>
  );
}

/** Superset of the report query parameters; each endpoint reads the ones it knows. */
type Q = { from: string; to: string; accountId?: string; includeInternalBooks?: boolean; granularity?: Filters["granularity"]; basis?: Filters["basis"] };

function CashFlow({ orgId, query }: { orgId: string; query: Q }) {
  const q = useQuery({
    queryKey: keys.scoped(orgId, "reports", "cash-flow", query),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/reports/cash-flow", { params: { path: { orgId }, query } })),
    placeholderData: (p) => p,
  });
  // One choice per currency: switching one chart to a table leaves the others as they are.
  const [tables, setTables] = useState<Record<string, boolean>>({});
  if (q.isPending) return <TableSkeleton />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;
  const series = q.data.currencies ?? [];
  return (
    <>
      <Nature nature={q.data.nature} generatedAt={q.data.generatedAt} />
      {series.length === 0 ? <Panel><ModularEmptyState title="Aucun flux sur la période" description="Importez des relevés ou élargissez la période." action={<ImportLink />} /></Panel> : series.map((s) => {
        const cur = s.currency ?? "XOF";
        const table = tables[cur] ?? false;
        const data = (s.buckets ?? []).map((b) => ({ label: formatDate(b.periodStart), b, in: b.inflowMinor ?? 0, out: Math.abs(b.outflowMinor ?? 0) }));
        return (
          <section key={cur} aria-label={`Flux importés en ${cur}`} className="mb-10">
            <div className="k-hero mb-4 grid gap-x-6 gap-y-4 px-5 py-6 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_auto] lg:items-end">
              <FinancialMetric label={`Flux net · ${cur}`} amountMinor={s.totals?.netMinor ?? 0} currency={cur} signed emphasis onHero />
              <FinancialMetric label="Entrées importées" amountMinor={s.totals?.inflowMinor ?? 0} currency={cur} onHero />
              <FinancialMetric label="Sorties importées" amountMinor={s.totals?.outflowMinor ?? 0} currency={cur} onHero />
              <FinancialMetric label="Transactions" value={(s.totals?.transactionCount ?? 0).toLocaleString("fr-FR")} onHero />
            </div>
            <Panel className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
              <h2 className="k-section text-navy">Par période · {cur}</h2>
              <ViewToggle table={table} onChange={(t) => setTables((x) => ({ ...x, [cur]: t }))} currency={cur} />
            </div>
            {table ? (
              <div className="relative overflow-x-auto">
                <table className="w-full text-sm tabular">
                  <caption className="sr-only">Flux importés par période en {cur}</caption>
                  <thead><tr className="border-b border-line text-left text-xs text-muted"><th scope="col" className="py-2 pr-4 font-medium">Période</th><th scope="col" className="py-2 pr-4 text-right font-medium">Entrées</th><th scope="col" className="py-2 pr-4 text-right font-medium">Sorties</th><th scope="col" className="py-2 pr-4 text-right font-medium">Net</th><th scope="col" className="py-2 text-right font-medium">Transactions</th></tr></thead>
                  <tbody>{data.map(({ b }) => (
                    <tr key={b.periodStart} className="border-b border-line/60">
                      <td className="py-2 pr-4">{formatDate(b.periodStart)} → {formatDate(b.periodEnd)}</td>
                      <td className="py-2 pr-4 text-right">{formatMoney(b.inflowMinor ?? 0, cur)}</td>
                      <td className="py-2 pr-4 text-right">{formatMoney(b.outflowMinor ?? 0, cur)}</td>
                      <td className="py-2 pr-4 text-right font-medium">{formatMoney(b.netMinor ?? 0, cur, { signed: true })}</td>
                      <td className="py-2 text-right">{b.transactionCount}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : (
              <figure aria-label={`Graphique des entrées et sorties importées en ${cur}. La vue Tableau donne les valeurs exactes.`} className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data} barGap={2} barCategoryGap="24%" margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--color-line)" />
                    <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--color-field)" }} tick={{ fontSize: 11, fill: "var(--color-muted)" }} interval="preserveStartEnd" minTickGap={16} />
                    <YAxis tickLine={false} axisLine={false} width={56} tick={{ fontSize: 11, fill: "var(--color-muted)" }} tickFormatter={(v: number) => axisValue(v, cur)} />
                    <Tooltip cursor={{ fill: "var(--color-forest-soft)" }} content={(p) => <FlowTooltip active={p.active} payload={p.payload} currency={cur} />} />
                    <Legend verticalAlign="top" align="right" iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, paddingBottom: 8 }} formatter={(v: string) => <span style={{ color: "var(--color-ink)" }}>{v}</span>} />
                    <Bar dataKey="in" name="Entrées" fill="var(--color-chart-in)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    <Bar dataKey="out" name="Sorties" fill="var(--color-chart-out)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </figure>
            )}
            </Panel>
          </section>
        );
      })}
    </>
  );
}

/** The step that fills an empty report, for those who may take it. */
function ImportLink() {
  const { orgId, permissions } = useOrganization();
  return permissions.has("IMPORT_CREATE") ? <ButtonLink href={`/app/${orgId}/imports/new`} variant="secondary">Importer un relevé</ButtonLink> : null;
}

function FlowTooltip({ active, payload, currency }: { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }>; currency: string }) {
  const b = (payload?.[0]?.payload as { b?: Schemas["CashFlowBucket"] } | undefined)?.b;
  if (!active || !b) return null;
  return (
    <div className="rounded-sm border border-line bg-surface px-3 py-2 text-xs shadow-overlay tabular">
      <p className="mb-1 font-medium text-navy">{formatDate(b.periodStart)} → {formatDate(b.periodEnd)}</p>
      <p><span className="mr-1.5 inline-block size-2 bg-chart-in" aria-hidden />Entrées {formatMoney(b.inflowMinor ?? 0, currency)}</p>
      <p><span className="mr-1.5 inline-block size-2 bg-chart-out" aria-hidden />Sorties {formatMoney(b.outflowMinor ?? 0, currency)}</p>
      <p className="mt-1 font-medium">Net {formatMoney(b.netMinor ?? 0, currency, { signed: true })} · {plural(b.transactionCount ?? 0, "transaction", "transactions")}</p>
    </div>
  );
}

function Breakdown({ orgId, kind, query }: { orgId: string; kind: "expenses-by-category" | "revenue-by-category"; query: Q }) {
  const q = useQuery({
    queryKey: keys.scoped(orgId, "reports", kind, query),
    queryFn: () => kind === "expenses-by-category"
      ? unwrap(api.GET("/api/v1/organizations/{orgId}/reports/expenses-by-category", { params: { path: { orgId }, query } }))
      : unwrap(api.GET("/api/v1/organizations/{orgId}/reports/revenue-by-category", { params: { path: { orgId }, query } })),
    placeholderData: (p) => p,
  });
  if (q.isPending) return <TableSkeleton />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;
  const series = q.data.currencies ?? [];
  const approved = kind === "expenses-by-category" && query.basis === "APPROVED_EXPENSES";
  return (
    <>
      <Nature nature={q.data.nature} generatedAt={q.data.generatedAt} />
      {series.length === 0 ? <Panel><ModularEmptyState title="Aucune donnée sur la période" description={approved ? "Aucune dépense approuvée sur cette période. Élargissez la période ou choisissez la base « Débits importés »." : "Importez un relevé ou élargissez la période. Les transactions sans catégorie sont regroupées sous « Non catégorisé »."} action={approved ? undefined : <ImportLink />} /></Panel> : series.map((s) => {
        const cur = s.currency ?? "XOF";
        const lines = [...(s.categories ?? [])].sort((a, b) => Math.abs(b.amountMinor ?? 0) - Math.abs(a.amountMinor ?? 0));
        return (
          <Panel key={cur} className="mb-6 p-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="k-section text-navy">{cur}</h2>
              <p className="text-sm text-muted tabular">Total {formatMoney(s.totalMinor ?? 0, cur)} · {approved ? plural(s.count ?? 0, "dépense", "dépenses") : plural(s.count ?? 0, "transaction", "transactions")}</p>
            </div>
            {/* Ranked horizontal bars drawn in HTML: exact labels, readable on mobile, a table by construction. */}
            <table className="w-full text-sm tabular">
              <caption className="sr-only">Répartition par catégorie en {cur}</caption>
              <thead><tr className="text-left text-xs text-muted"><th scope="col" className="pb-2 font-medium">Catégorie</th><th scope="col" className="w-2/5 pb-2 font-medium"><span className="sr-only">Part</span></th><th scope="col" className="pb-2 text-right font-medium">Montant</th><th scope="col" className="pb-2 text-right font-medium">Part</th></tr></thead>
              <tbody>{lines.map((l) => {
                const share = (l.shareBasisPoints ?? 0) / 100;
                return (
                  <tr key={l.categoryId ?? "none"} className="border-t border-line/60">
                    <td className="py-2 pr-3">{l.uncategorized ? <span className="text-muted">Non catégorisé</span> : l.categoryName}<span className="ml-1 text-xs text-muted">({l.count})</span></td>
                    <td className="py-2 pr-3" aria-hidden><span className="block h-2 rounded-r-[4px] bg-chart-single" style={{ width: `${Math.max(share, 0.5)}%` }} /></td>
                    <td className="py-2 pr-3 text-right">{formatMoney(l.amountMinor ?? 0, cur)}</td>
                    <td className="py-2 text-right text-muted">{share.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </Panel>
        );
      })}
    </>
  );
}

function Reconciliation({ orgId, query }: { orgId: string; query: Q }) {
  const q = useQuery({
    queryKey: keys.scoped(orgId, "reports", "reconciliation", query),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/reports/reconciliation", { params: { path: { orgId }, query } })),
    placeholderData: (p) => p,
  });
  if (q.isPending) return <TableSkeleton />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;
  const rate = (bp?: number) => `${((bp ?? 0) / 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
  return (
    <>
      <Nature nature={q.data.nature} generatedAt={q.data.generatedAt} />
      {(q.data.totals ?? []).length === 0 ? <Panel><ModularEmptyState title="Aucune transaction sur la période" description="Le taux de rapprochement apparaîtra après vos premiers imports." action={<ImportLink />} /></Panel> : null}
      {(q.data.totals ?? []).map((t) => (
        <div key={t.currency} className="k-hero mb-6 grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <FinancialMetric label={`Taux de rapprochement · ${t.currency}`} value={rate(t.reconciliationRateBasisPoints)} emphasis onHero />
          <FinancialMetric label="Rapprochées" value={`${t.reconciledCount} / ${t.transactionCount}`} onHero />
          <FinancialMetric label="Montant rapproché" amountMinor={t.reconciledAmountMinor ?? 0} currency={t.currency} onHero />
          <FinancialMetric label="Montant non rapproché" amountMinor={t.unreconciledAmountMinor ?? 0} currency={t.currency} onHero />
          <FinancialMetric label="Exceptions ouvertes" value={String(t.openExceptionCount ?? 0)} onHero />
        </div>
      ))}
      {(q.data.accounts ?? []).length > 0 ? (
        <Panel className="relative overflow-x-auto">
          <table className="w-full text-sm tabular">
            <caption className="sr-only">Rapprochement par compte</caption>
            <thead><tr className="border-b border-line text-left text-xs text-muted">
              <th scope="col" className="px-4 py-2 font-medium">Compte</th><th scope="col" className="px-4 py-2 font-medium">Taux</th><th scope="col" className="px-4 py-2 text-right font-medium">Non rapproché</th><th scope="col" className="px-4 py-2 text-right font-medium">À valider</th><th scope="col" className="px-4 py-2 text-right font-medium">Exceptions</th>
            </tr></thead>
            <tbody>{q.data.accounts!.map((a) => {
              const exceptions = Object.values(a.openExceptions ?? {}).reduce((x, y) => x + y, 0);
              const pct = (a.reconciliationRateBasisPoints ?? 0) / 100;
              return (
                <tr key={a.accountId} className="border-b border-line/60">
                  <td className="px-4 py-2"><span className="font-medium text-navy">{a.accountName}</span> <span className="text-xs text-muted">{a.currency}</span></td>
                  <td className="px-4 py-2"><span className="flex items-center gap-2"><span className="k-track block h-2 w-24 overflow-hidden rounded-full" aria-hidden><span className="block h-full bg-chart-single" style={{ width: `${pct}%` }} /></span>{rate(a.reconciliationRateBasisPoints)}</span></td>
                  <td className="px-4 py-2 text-right">{formatMoney(a.unreconciledAmountMinor ?? 0, a.currency ?? "XOF")} <span className="text-xs text-muted">({a.unreconciledCount})</span></td>
                  <td className="px-4 py-2 text-right">{a.pendingProposalCount}</td>
                  <td className="px-4 py-2 text-right">{exceptions}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </Panel>
      ) : null}
    </>
  );
}
