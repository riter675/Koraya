"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/DataTable";
import { FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { useCategories } from "@/features/financial-data/queries";
import { api, newIdempotencyKey, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { isApiError } from "@/lib/errors/api-error";
import { focusInvalid } from "@/lib/focusInvalid";
import { isoDay } from "@/lib/formatting/dates";
import { decimalBodySerializer, decimalToken, formatAmount, MoneyParseError, parseMoney } from "@/lib/formatting/money";
import { CURRENCIES } from "@/lib/reference-data";
import { useSupplierOptions } from "./queries";

type Expense = Schemas["ExpenseView"];

/** Create a draft expense, or edit one (author only, draft only; the backend enforces both). */
export function ExpenseForm({ orgId, defaultCurrency, expense }: { orgId: string; defaultCurrency: string; expense?: Expense }) {
  const router = useRouter();
  const qc = useQueryClient();
  const suppliers = useSupplierOptions(orgId);
  const categories = useCategories(orgId);
  const [v, setV] = useState({
    description: expense?.description ?? "",
    amount: expense?.amountMinor != null && expense.currency ? formatAmount(expense.amountMinor, expense.currency).replace(/[  ]/g, " ") : "",
    currency: expense?.currency ?? defaultCurrency,
    expenseDate: expense?.expenseDate ?? isoDay(new Date()),
    dueDate: expense?.dueDate ?? "",
    invoiceReference: expense?.invoiceReference ?? "",
    supplierId: expense?.supplierId ?? "",
    categoryId: expense?.categoryId ?? "",
  });
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(newIdempotencyKey());
  useEffect(() => { key.current = newIdempotencyKey(); }, [v]);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const fe: Record<string, string> = {};
    let minor: bigint | null = null;
    try {
      minor = parseMoney(v.amount, v.currency);
      if (minor <= 0n) fe.amount = "Le montant doit être positif.";
    } catch (x) { fe.amount = x instanceof MoneyParseError ? x.message : "Montant invalide"; }
    if (!v.description.trim()) fe.description = "Description requise.";
    if (!v.expenseDate) fe.expenseDate = "Date requise.";
    if (v.expenseDate > isoDay(new Date())) fe.expenseDate = "La date ne peut pas être dans le futur.";
    if (v.dueDate && v.dueDate < v.expenseDate) fe.dueDate = "L'échéance ne peut pas précéder la date de la dépense.";
    setFieldErr(fe);
    if (Object.keys(fe).length || minor === null) return focusInvalid(e.currentTarget as HTMLElement);
    const body = {
      description: v.description.trim(), amount: decimalToken(minor, v.currency), currency: v.currency, expenseDate: v.expenseDate,
      dueDate: v.dueDate || null, invoiceReference: v.invoiceReference.trim() || null, supplierId: v.supplierId || null, categoryId: v.categoryId || null,
    };
    setBusy(true); setErr(null);
    try {
      if (expense) {
        await unwrap(api.PATCH("/api/v1/organizations/{orgId}/expenses/{id}", {
          params: { path: { orgId, id: expense.id! }, header: { "If-Match": String(expense.version ?? "") } }, body, bodySerializer: decimalBodySerializer,
        }));
        await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "expenses") });
        router.push(`/app/${orgId}/expenses/${expense.id}`);
      } else {
        const raw = await unwrap(api.POST("/api/v1/organizations/{orgId}/expenses", {
          params: { path: { orgId }, header: { "Idempotency-Key": key.current } }, body, bodySerializer: decimalBodySerializer,
        }));
        // The idempotent endpoint is documented as returning the stored JSON; accept either form.
        const created = (typeof raw === "string" ? JSON.parse(raw) : raw) as Expense;
        await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "expenses") });
        router.push(`/app/${orgId}/expenses/${created.id}`);
      }
    } catch (x) {
      if (isApiError(x) && Object.keys(x.fieldErrors).length) setFieldErr(x.fieldErrors);
      if (isApiError(x) && (x.code === "INVALID_AMOUNT_PRECISION" || x.code === "INVALID_AMOUNT")) setFieldErr((f) => ({ ...f, amount: "Montant invalide pour cette devise." }));
      if (isApiError(x) && x.code === "INVALID_DATE") setFieldErr((f) => ({ ...f, expenseDate: "Date refusée (future, de plus de 10 ans, ou échéance antérieure)." }));
      setErr(x);
    } finally { setBusy(false); }
  }

  const expenseCategories = (categories.data ?? []).filter((c) => c.kind !== "INCOME");
  return (
    <form onSubmit={submit} noValidate>
      <Panel className="grid max-w-3xl gap-5 p-5 md:grid-cols-2">
        {err ? <div className="md:col-span-2"><FormError error={err} /></div> : null}
        <TextField className="md:col-span-2" label="Description" required maxLength={500} value={v.description} onChange={set("description")} error={fieldErr.description} />
        <TextField label="Montant" required inputMode="decimal" mono value={v.amount} onChange={set("amount")} error={fieldErr.amount}
          hint={v.currency === "XOF" || v.currency === "XAF" ? "Sans décimales, ex. 250 000" : "Ex. 1 250,50"} />
        <SelectField label="Devise" required value={v.currency} onChange={set("currency")}>{CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}</SelectField>
        <TextField label="Date de la dépense" type="date" required max={isoDay(new Date())} value={v.expenseDate} onChange={set("expenseDate")} error={fieldErr.expenseDate} />
        <TextField label="Échéance de paiement" type="date" min={v.expenseDate} value={v.dueDate} onChange={set("dueDate")} error={fieldErr.dueDate} />
        <SelectField label="Fournisseur" value={v.supplierId} onChange={set("supplierId")} error={fieldErr.supplierId}>
          <option value="">Aucun</option>
          {suppliers.data?.items?.filter((s) => !s.archived).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </SelectField>
        <SelectField label="Catégorie" value={v.categoryId} onChange={set("categoryId")} error={fieldErr.categoryId} hint="Nécessaire pour le suivi budgétaire.">
          <option value="">Aucune</option>
          {expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectField>
        <TextField className="md:col-span-2" label="Référence de facture" mono maxLength={100} value={v.invoiceReference} onChange={set("invoiceReference")} />
        <div className="flex gap-2 md:col-span-2">
          <Button type="submit" loading={busy}>{expense ? "Enregistrer le brouillon" : "Créer le brouillon"}</Button>
          <Button variant="ghost" onClick={() => router.push(expense ? `/app/${orgId}/expenses/${expense.id}` : `/app/${orgId}/expenses`)}>Annuler</Button>
        </div>
      </Panel>
    </form>
  );
}
