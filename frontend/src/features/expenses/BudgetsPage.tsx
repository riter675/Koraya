"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useCategories } from "@/features/financial-data/queries";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { cx } from "@/lib/cx";
import { errorMessage } from "@/lib/errors/messages";
import { isApiError } from "@/lib/errors/api-error";
import { formatDate, isoDay, presetPeriod } from "@/lib/formatting/dates";
import { decimalBodySerializer, decimalToken, formatMoney, MoneyParseError, parseMoney } from "@/lib/formatting/money";
import { BUDGET_HEALTH, statusOf } from "@/lib/formatting/status";
import { CURRENCIES } from "@/lib/reference-data";

type Budget = Schemas["BudgetView"];

function Gauge({ b }: { b: Budget }) {
  const used = Math.min(100, (b.utilisationBasisPoints ?? 0) / 100);
  const committed = b.amountMinor ? Math.min(100 - used, (Number(b.committedMinor ?? 0) / b.amountMinor) * 100) : 0;
  const threshold = b.warningThresholdPct ?? 80;
  return (
    <div className="relative h-2 overflow-hidden rounded-full bg-line" aria-hidden>
      <span className={cx("absolute inset-y-0 left-0", b.health === "EXCEEDED" ? "bg-danger" : b.health === "WARNING" ? "bg-warning" : "bg-navy")} style={{ width: `${used}%` }} />
      <span className="absolute inset-y-0 bg-electric/40" style={{ left: `${used}%`, width: `${committed}%` }} />
      <span className="absolute inset-y-0 w-px bg-graphite" style={{ left: `${threshold}%` }} />
    </div>
  );
}

export function BudgetsPage() {
  const { orgId, permissions, currency } = useOrganization();
  const qc = useQueryClient();
  const notify = useToast();
  const [creating, setCreating] = useState(false);
  const [activeOn, setActiveOn] = useState(isoDay(new Date()));
  const q = useQuery({
    queryKey: keys.scoped(orgId, "budgets", activeOn),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/budgets", { params: { path: { orgId }, query: { activeOn: activeOn || undefined } } })),
  });
  async function archive(b: Budget) {
    try {
      await unwrap(api.DELETE("/api/v1/organizations/{orgId}/budgets/{id}", { params: { path: { orgId, id: b.id! } } }));
      notify({ kind: "success", text: "Budget archivé." });
      await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "budgets") });
    } catch (e) { notify({ kind: "error", text: errorMessage(e), traceId: isApiError(e) ? e.traceId : undefined }); }
  }
  return (
    <>
      <ArchitecturalSectionHeader index="E3" eyebrow="Dépenses" title="Budgets"
        description="Plafonds par catégorie, devise et période. Consommé = dépenses approuvées ou payées ; engagé = dépenses soumises en attente d'approbation."
        actions={permissions.has("BUDGET_MANAGE") ? <Button onClick={() => setCreating(true)}><Plus aria-hidden className="size-4" />Nouveau budget</Button> : null} />
      <TextField label="Budgets actifs à la date du" type="date" className="mb-4 w-60" value={activeOn} onChange={(e) => setActiveOn(e.target.value)} />
      <p className="mb-4 text-xs text-muted">La modification d&apos;un budget existant n&apos;est pas encore proposée par la plateforme : archivez-le puis recréez-le.</p>
      {q.isPending ? <TableSkeleton /> : q.isError ? <ErrorPanel error={q.error} onRetry={() => void q.refetch()} /> : q.data.length === 0 ? (
        <Panel><ModularEmptyState title="Aucun budget actif à cette date" description="Créez un budget pour suivre la consommation d'une catégorie de dépenses." /></Panel>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {q.data.map((b) => {
            const h = statusOf(BUDGET_HEALTH, b.health);
            const cur = b.currency ?? currency;
            return (
              <Panel key={b.id} className="flex flex-col gap-4 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate font-semibold text-navy">{b.name}</h2>
                    <p className="text-xs text-muted">{b.categoryName} · {formatDate(b.periodStart)} → {formatDate(b.periodEnd)}</p>
                  </div>
                  <Badge tone={h.tone}>{h.label}</Badge>
                </div>
                <div>
                  <p className="font-display text-xl font-bold text-navy tabular">{formatMoney(Number(b.consumedMinor ?? 0), cur)}<span className="text-sm font-normal text-muted"> / {formatMoney(b.amountMinor ?? 0, cur)}</span></p>
                  <p className="text-xs text-muted tabular">{((b.utilisationBasisPoints ?? 0) / 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} % consommé · seuil d&apos;alerte {b.warningThresholdPct} %</p>
                </div>
                <Gauge b={b} />
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div><dt className="text-muted">Engagé (soumis)</dt><dd className="font-medium tabular">{formatMoney(Number(b.committedMinor ?? 0), cur)}</dd></div>
                  <div><dt className="text-muted">Restant</dt><dd className={cx("font-medium tabular", Number(b.remainingMinor ?? 0) < 0 && "text-danger")}>{formatMoney(Number(b.remainingMinor ?? 0), cur)}</dd></div>
                </dl>
                {permissions.has("BUDGET_MANAGE") ? <div><Button size="sm" variant="ghost" onClick={() => void archive(b)}><Archive aria-hidden className="size-4" />Archiver</Button></div> : null}
              </Panel>
            );
          })}
        </div>
      )}
      <BudgetDialog open={creating} onClose={() => setCreating(false)} orgId={orgId} defaultCurrency={currency} />
    </>
  );
}

function BudgetDialog({ open, onClose, orgId, defaultCurrency }: { open: boolean; onClose: () => void; orgId: string; defaultCurrency: string }) {
  const qc = useQueryClient();
  const categories = useCategories(orgId, open);
  const month = presetPeriod("month");
  const [v, setV] = useState({ name: "", categoryId: "", currency: defaultCurrency, amount: "", periodStart: month.from, periodEnd: month.to, threshold: "80" });
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const s = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  async function submit(e: FormEvent) {
    e.preventDefault();
    const fe: Record<string, string> = {};
    let minor: bigint | null = null;
    try { minor = parseMoney(v.amount, v.currency); if (minor <= 0n) fe.amount = "Le montant doit être positif."; }
    catch (x) { fe.amount = x instanceof MoneyParseError ? x.message : "Montant invalide"; }
    if (!v.categoryId) fe.categoryId = "Catégorie requise.";
    if (v.periodEnd < v.periodStart) fe.periodEnd = "La fin doit suivre le début.";
    const t = Number(v.threshold);
    if (!Number.isInteger(t) || t < 1 || t > 100) fe.threshold = "Entre 1 et 100.";
    setFieldErr(fe);
    if (Object.keys(fe).length || minor === null) return;
    setErr(null); setBusy(true);
    try {
      await unwrap(api.POST("/api/v1/organizations/{orgId}/budgets", { params: { path: { orgId } }, bodySerializer: decimalBodySerializer,
        body: { name: v.name.trim(), categoryId: v.categoryId, currency: v.currency, amount: decimalToken(minor, v.currency), periodStart: v.periodStart, periodEnd: v.periodEnd, warningThresholdPct: t } }));
      await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "budgets") });
      onClose();
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Nouveau budget" footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button type="submit" form="budget-form" loading={busy}>Créer</Button></>}>
      <form id="budget-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><FormError error={err} /></div>
        <TextField className="sm:col-span-2" label="Nom" required maxLength={120} value={v.name} onChange={s("name")} />
        <SelectField label="Catégorie" required value={v.categoryId} onChange={s("categoryId")} error={fieldErr.categoryId}>
          <option value="">Choisir…</option>
          {(categories.data ?? []).filter((c) => c.kind !== "INCOME").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectField>
        <SelectField label="Devise" required value={v.currency} onChange={s("currency")}>{CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}</SelectField>
        <TextField label="Plafond" required inputMode="decimal" mono value={v.amount} onChange={s("amount")} error={fieldErr.amount} />
        <TextField label="Seuil d'alerte (%)" inputMode="numeric" value={v.threshold} onChange={s("threshold")} error={fieldErr.threshold} />
        <TextField label="Début" type="date" required value={v.periodStart} onChange={s("periodStart")} />
        <TextField label="Fin" type="date" required value={v.periodEnd} onChange={s("periodEnd")} error={fieldErr.periodEnd} />
      </form>
    </Dialog>
  );
}
