"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, History, Pencil, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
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
import { focusInvalid } from "@/lib/focusInvalid";
import { isApiError } from "@/lib/errors/api-error";
import { formatDate, formatDateTime, isoDay, presetPeriod } from "@/lib/formatting/dates";
import { decimalBodySerializer, decimalToken, formatMoney, minorDigits, MoneyParseError, parseMoney, toDecimalString } from "@/lib/formatting/money";
import { BUDGET_HEALTH, statusOf } from "@/lib/formatting/status";
import { CURRENCIES } from "@/lib/reference-data";

type Budget = Schemas["BudgetView"];

function Gauge({ b }: { b: Budget }) {
  const used = Math.min(100, (b.utilisationBasisPoints ?? 0) / 100);
  const committed = b.amountMinor ? Math.min(100 - used, (Number(b.committedMinor ?? 0) / b.amountMinor) * 100) : 0;
  const overcommitted = b.health === "OVERCOMMITTED";
  const threshold = b.warningThresholdPct ?? 80;
  return (
    <div className="k-track relative h-2 overflow-hidden rounded-full" aria-hidden>
      <span className={cx("absolute inset-y-0 left-0", b.health === "EXCEEDED" ? "bg-danger" : b.health === "WARNING" ? "bg-warning" : "bg-strong")} style={{ width: `${used}%` }} />
      <span className={cx("absolute inset-y-0", overcommitted ? "bg-warning/60" : "bg-forest/40")} style={{ left: `${used}%`, width: `${committed}%` }} />
      <span className="absolute inset-y-0 w-px bg-ink" style={{ left: `${threshold}%` }} />
    </div>
  );
}

export function BudgetsPage() {
  const { orgId, permissions, currency } = useOrganization();
  const qc = useQueryClient();
  const notify = useToast();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [archiving, setArchiving] = useState<Budget | null>(null);
  const [historyOf, setHistoryOf] = useState<Budget | null>(null);
  const [activeOn, setActiveOn] = useState(isoDay(new Date()));
  const q = useQuery({
    queryKey: keys.scoped(orgId, "budgets", activeOn),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/budgets", { params: { path: { orgId }, query: { activeOn: activeOn || undefined } } })),
  });
  async function archive(b: Budget) {
    await unwrap(api.DELETE("/api/v1/organizations/{orgId}/budgets/{id}", { params: { path: { orgId, id: b.id! } } }));
    notify({ kind: "success", text: "Budget archivé." });
    await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "budgets") });
  }
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Dépenses" title="Budgets"
        description="Un plafond de dépenses par catégorie, devise et période. KORAYA vous alerte avant le dépassement."
        actions={permissions.has("BUDGET_MANAGE") ? <Button onClick={() => setCreating(true)}><Plus aria-hidden className="size-4" />Nouveau budget</Button> : null} />
      <TextField label="Budgets actifs à la date du" type="date" className="mb-4 w-60" value={activeOn} onChange={(e) => setActiveOn(e.target.value)} />
      <details className="mb-4 max-w-2xl text-sm text-muted">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-link">Comment lire un budget ?</summary>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 pb-2">
          <dt className="font-medium text-navy">Consommé</dt><dd>dépenses approuvées ou payées</dd>
          <dt className="font-medium text-navy">Engagé</dt><dd>dépenses soumises, en attente d&apos;approbation</dd>
          <dt className="font-medium text-navy">Restant</dt><dd>plafond − consommé</dd>
          <dt className="font-medium text-navy">Disponible</dt><dd>plafond − consommé − engagé</dd>
        </dl>
        <p>Modifier le plafond ou la période demande un motif, gardé dans l&apos;historique.</p>
      </details>
      {q.isPending ? <TableSkeleton /> : q.isError ? <ErrorPanel error={q.error} onRetry={() => void q.refetch()} /> : q.data.length === 0 ? (
        <Panel><ModularEmptyState title="Aucun budget actif à cette date" description="Un budget fixe un plafond pour une catégorie de dépenses sur une période, et vous alerte avant le dépassement." action={permissions.has("BUDGET_MANAGE") ? <Button variant="secondary" onClick={() => setCreating(true)}><Plus aria-hidden className="size-4" />Créer un budget</Button> : undefined} /></Panel>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {q.data.map((b) => {
            const h = statusOf(BUDGET_HEALTH, b.health);
            const cur = b.currency ?? currency;
            return (
              <Panel key={b.id} className="flex min-w-0 flex-col gap-4 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="line-clamp-2 font-semibold break-words text-navy" title={b.name}>{b.name}</h2>
                    <p className="text-xs text-muted">{b.categoryName} · {formatDate(b.periodStart)} → {formatDate(b.periodEnd)}</p>
                  </div>
                  <Badge tone={h.tone} className="shrink-0">{h.label}</Badge>
                </div>
                <div>
                  <p className="text-xl font-bold tracking-tight text-navy tabular">{formatMoney(Number(b.consumedMinor ?? 0), cur)}<span className="text-sm font-normal text-muted"> / {formatMoney(b.amountMinor ?? 0, cur)}</span></p>
                  <p className="text-xs text-muted tabular">{((b.utilisationBasisPoints ?? 0) / 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} % consommé · seuil d&apos;alerte {b.warningThresholdPct} %</p>
                </div>
                <Gauge b={b} />
                <dl className="grid grid-cols-3 gap-2 text-xs">
                  <div><dt className="text-muted">Engagé (soumis)</dt><dd className="font-medium tabular">{formatMoney(Number(b.committedMinor ?? 0), cur)}</dd></div>
                  <div><dt className="text-muted">Restant</dt><dd className={cx("font-medium tabular", Number(b.remainingMinor ?? 0) < 0 && "text-danger")}>{formatMoney(Number(b.remainingMinor ?? 0), cur)}</dd></div>
                  <div><dt className="text-muted" title="Plafond moins consommé moins engagé">Disponible</dt><dd className={cx("font-medium tabular", Number(b.availableMinor ?? 0) < 0 && "text-danger")}>{formatMoney(Number(b.availableMinor ?? 0), cur)}</dd></div>
                </dl>
                {b.health === "OVERCOMMITTED" ? (
                  <p className="-mt-2 text-xs text-warning">Approuver toutes les dépenses en attente dépasserait le plafond de {formatMoney(-Number(b.availableMinor ?? 0), cur)}.</p>
                ) : null}
                <div className="mt-auto flex flex-wrap gap-1 border-t border-line pt-3">
                  {permissions.has("BUDGET_MANAGE") ? <Button size="sm" variant="ghost" onClick={() => setEditing(b)}><Pencil aria-hidden className="size-4" />Modifier</Button> : null}
                  <Button size="sm" variant="ghost" onClick={() => setHistoryOf(b)}><History aria-hidden className="size-4" />Historique</Button>
                  {permissions.has("BUDGET_MANAGE") ? <Button size="sm" variant="ghost" onClick={() => setArchiving(b)}><Archive aria-hidden className="size-4" />Archiver</Button> : null}
                </div>
              </Panel>
            );
          })}
        </div>
      )}
      <BudgetDialog open={creating} onClose={() => setCreating(false)} orgId={orgId} defaultCurrency={currency} />
      <ConfirmDialog open={archiving !== null} onClose={() => setArchiving(null)} onConfirm={() => archive(archiving!)} title="Archiver le budget" confirmLabel="Archiver" tone="danger">
        <p className="font-medium text-navy">{archiving?.name}</p>
        <p>Il ne suivra plus les dépenses et n&apos;alertera plus en cas de dépassement. Les dépenses elles-mêmes ne changent pas. Un budget archivé ne se restaure pas : il faudrait en créer un nouveau.</p>
      </ConfirmDialog>
      <EditBudgetDialog budget={editing} onClose={() => setEditing(null)} orgId={orgId} />
      <BudgetHistoryDialog budget={historyOf} onClose={() => setHistoryOf(null)} orgId={orgId} />
    </>
  );
}

function BudgetDialog({ open, onClose, orgId, defaultCurrency }: { open: boolean; onClose: () => void; orgId: string; defaultCurrency: string }) {
  const qc = useQueryClient();
  const notify = useToast();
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
    if (!v.name.trim()) fe.name = "Nom requis.";
    if (!v.categoryId) fe.categoryId = "Catégorie requise.";
    if (v.periodEnd < v.periodStart) fe.periodEnd = "La fin doit suivre le début.";
    const t = Number(v.threshold);
    if (!Number.isInteger(t) || t < 1 || t > 100) fe.threshold = "Entre 1 et 100.";
    setFieldErr(fe);
    if (Object.keys(fe).length || minor === null) return focusInvalid(e.currentTarget as HTMLElement);
    setErr(null); setBusy(true);
    try {
      await unwrap(api.POST("/api/v1/organizations/{orgId}/budgets", { params: { path: { orgId } }, bodySerializer: decimalBodySerializer,
        body: { name: v.name.trim(), categoryId: v.categoryId, currency: v.currency, amount: decimalToken(minor, v.currency), periodStart: v.periodStart, periodEnd: v.periodEnd, warningThresholdPct: t } }));
      await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "budgets") });
      notify({ kind: "success", text: "Budget créé." });
      setV({ ...v, name: "", categoryId: "", amount: "" });
      onClose();
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Nouveau budget" footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button type="submit" form="budget-form" loading={busy}>Créer</Button></>}>
      <form id="budget-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        {err ? <div className="sm:col-span-2"><FormError error={err} /></div> : null}
        <TextField className="sm:col-span-2" label="Nom" required maxLength={120} value={v.name} onChange={s("name")} error={fieldErr.name} />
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

type Revision = Schemas["BudgetRevisionView"];

/**
 * Revises a budget. Category and currency are fixed (another category or currency is another budget). Changing the
 * amount or the period needs a reason, kept in the history. A ceiling below what is already used is only accepted after
 * the server reports it (BUDGET_BELOW_USAGE) and the person confirms explicitly.
 */
function EditBudgetDialog({ budget, onClose, orgId }: { budget: Budget | null; onClose: () => void; orgId: string }) {
  const qc = useQueryClient();
  const notify = useToast();
  const cur = budget?.currency ?? "XOF";
  const initial = (b: Budget) => ({
    name: b.name ?? "", amount: toDecimalString(b.amountMinor ?? 0, minorDigits(b.currency ?? "XOF")).replace(".", ","),
    periodStart: b.periodStart ?? "", periodEnd: b.periodEnd ?? "", threshold: String(b.warningThresholdPct ?? 80), reason: "",
  });
  const [v, setV] = useState({ name: "", amount: "", periodStart: "", periodEnd: "", threshold: "80", reason: "" });
  const [shown, setShown] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const [err, setErr] = useState<unknown>(null);
  const [belowUsage, setBelowUsage] = useState(false);
  const [acceptBelow, setAcceptBelow] = useState(false);
  const [busy, setBusy] = useState(false);
  if (budget && shown !== `${budget.id}:${budget.version}`) {
    setShown(`${budget.id}:${budget.version}`); setV(initial(budget)); setFieldErr({}); setErr(null); setBelowUsage(false); setAcceptBelow(false);
  }
  const s = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  function close() { setShown(null); onClose(); }

  let minor: bigint | null = null;
  try { minor = parseMoney(v.amount, cur); } catch { minor = null; }
  const financial = budget !== null && (minor !== BigInt(budget.amountMinor ?? 0) || v.periodStart !== budget.periodStart || v.periodEnd !== budget.periodEnd);

  async function submit(e: FormEvent) {
    e.preventDefault(); if (!budget) return;
    const fe: Record<string, string> = {};
    try { const m = parseMoney(v.amount, cur); if (m <= 0n) fe.amount = "Le montant doit être positif."; }
    catch (x) { fe.amount = x instanceof MoneyParseError ? x.message : "Montant invalide"; }
    if (!v.name.trim()) fe.name = "Nom requis.";
    if (v.periodEnd < v.periodStart) fe.periodEnd = "La fin doit suivre le début.";
    const t = Number(v.threshold);
    if (!Number.isInteger(t) || t < 1 || t > 100) fe.threshold = "Entre 1 et 100.";
    if (financial && !v.reason.trim()) fe.reason = "Indiquez le motif : il sera conservé dans l'historique du budget.";
    if (belowUsage && !acceptBelow) fe.acceptBelow = "Cochez la case pour confirmer.";
    setFieldErr(fe);
    if (Object.keys(fe).length || minor === null) return focusInvalid(e.currentTarget as HTMLElement);
    setErr(null); setBusy(true);
    try {
      await unwrap(api.PATCH("/api/v1/organizations/{orgId}/budgets/{id}", {
        params: { path: { orgId, id: budget.id! }, header: { "If-Match": `"${budget.version ?? 0}"` } }, bodySerializer: decimalBodySerializer,
        body: { name: v.name.trim(), amount: decimalToken(minor, cur), periodStart: v.periodStart, periodEnd: v.periodEnd, warningThresholdPct: t,
          reason: v.reason.trim() || undefined, allowBelowUsage: acceptBelow } }));
      await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "budgets") });
      notify({ kind: "success", text: "Budget modifié." }); close();
    } catch (x) {
      if (isApiError(x) && x.code === "BUDGET_BELOW_USAGE") setBelowUsage(true);
      setErr(x);
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={budget !== null} onClose={close} title="Modifier le budget"
      description={budget ? `${budget.categoryName} · ${cur}. La catégorie et la devise ne se modifient pas.` : undefined}
      footer={<><Button variant="ghost" onClick={close}>Annuler</Button><Button type="submit" form="budget-edit-form" loading={busy}>Enregistrer</Button></>}>
      <form id="budget-edit-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        {err ? <div className="sm:col-span-2"><FormError error={err} /></div> : null}
        <TextField className="sm:col-span-2" label="Nom" required maxLength={120} value={v.name} onChange={s("name")} error={fieldErr.name} />
        <TextField label={`Plafond (${cur})`} required inputMode="decimal" mono value={v.amount} onChange={(e) => { s("amount")(e); setBelowUsage(false); setAcceptBelow(false); }} error={fieldErr.amount} />
        <TextField label="Seuil d'alerte (%)" inputMode="numeric" value={v.threshold} onChange={s("threshold")} error={fieldErr.threshold} />
        <TextField label="Début" type="date" required value={v.periodStart} onChange={s("periodStart")} />
        <TextField label="Fin" type="date" required value={v.periodEnd} onChange={s("periodEnd")} error={fieldErr.periodEnd} />
        {financial ? (
          <TextField className="sm:col-span-2" label="Motif de la modification" required maxLength={500} value={v.reason} onChange={s("reason")} error={fieldErr.reason}
            hint="Le plafond et la période précédents restent consultables dans l'historique." />
        ) : null}
        {belowUsage ? (
          <label className="flex items-start gap-2 rounded-sm border border-warning/50 bg-warning-soft p-3 text-sm sm:col-span-2">
            <input type="checkbox" className="mt-0.5 size-4 accent-forest" checked={acceptBelow} onChange={(e) => setAcceptBelow(e.target.checked)} />
            <span>Je confirme un plafond inférieur aux dépenses déjà soumises, approuvées ou payées : le budget apparaîtra dépassé.
              {fieldErr.acceptBelow ? <span className="block text-danger">{fieldErr.acceptBelow}</span> : null}</span>
          </label>
        ) : null}
      </form>
    </Dialog>
  );
}

const CHANGE_LABEL: Record<string, string> = { CREATED: "Création", UPDATED: "Modification", ARCHIVED: "Archivage" };

function BudgetHistoryDialog({ budget, onClose, orgId }: { budget: Budget | null; onClose: () => void; orgId: string }) {
  const q = useQuery({
    queryKey: keys.scoped(orgId, "budgets", "history", budget?.id, budget?.version), enabled: budget !== null,
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/budgets/{id}/history", { params: { path: { orgId, id: budget!.id! } } })),
  });
  const cur = budget?.currency ?? "XOF";
  return (
    <Dialog open={budget !== null} onClose={onClose} title="Historique du budget" wide
      description={budget ? `${budget.name}. Chaque version conserve le plafond, la période et le seuil en vigueur, l'auteur et le motif.` : undefined}>
      {q.isPending ? <TableSkeleton /> : q.isError ? <ErrorPanel error={q.error} onRetry={() => void q.refetch()} /> : q.data.length === 0 ? (
        <p className="text-sm text-muted">Aucune révision enregistrée : ce budget a été créé avant la mise en place de l&apos;historique et n&apos;a pas été modifié depuis.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-line rounded-sm border border-line">
          {q.data.map((r) => (
            <li key={`${r.version}-${r.change}`} className="flex flex-col gap-1.5 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium text-navy">{CHANGE_LABEL[r.change ?? ""] ?? r.change} · version {r.version}</span>
                <span className="text-xs text-muted">{formatDateTime(r.changedAt)} · {r.changedByName}</span>
              </div>
              <RevisionDiff r={r} currency={cur} />
              {r.reason ? <p className="text-xs text-ink">Motif : {r.reason}</p> : null}
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  );
}

function RevisionDiff({ r, currency }: { r: Revision; currency: string }) {
  const c = r.current!;
  const p = r.previous;
  const rows: [string, string, string | null][] = [
    ["Nom", c.name ?? "", p && p.name !== c.name ? p.name ?? "" : null],
    ["Plafond", formatMoney(c.amountMinor ?? 0, currency), p && p.amountMinor !== c.amountMinor ? formatMoney(p.amountMinor ?? 0, currency) : null],
    ["Période", `${formatDate(c.periodStart)} → ${formatDate(c.periodEnd)}`,
      p && (p.periodStart !== c.periodStart || p.periodEnd !== c.periodEnd) ? `${formatDate(p.periodStart)} → ${formatDate(p.periodEnd)}` : null],
    ["Seuil d'alerte", `${c.warningThresholdPct} %`, p && p.warningThresholdPct !== c.warningThresholdPct ? `${p.warningThresholdPct} %` : null],
  ];
  // A creation shows every term; an update only what changed; an archive only states the terms it ended with.
  const shownRows = r.change === "UPDATED" ? rows.filter(([, , before]) => before !== null) : rows;
  return (
    <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-0.5 text-xs">
      {shownRows.map(([label, now, before]) => (
        <div key={label} className="contents">
          <dt className="text-muted">{label}</dt>
          <dd className="tabular">{before !== null ? <><span className="text-muted line-through">{before}</span> → </> : null}<span className="font-medium">{now}</span></dd>
        </div>
      ))}
    </dl>
  );
}
