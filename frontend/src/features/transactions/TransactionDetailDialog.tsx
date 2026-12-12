"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Amount } from "@/components/finance/Amount";
import { ReconciliationStatus } from "@/components/finance/ReconciliationStatus";
import { TransactionReference } from "@/components/finance/TransactionReference";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useCategories } from "@/features/financial-data/queries";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { formatDate, formatDateTime } from "@/lib/formatting/dates";
import { SOURCE_TYPE } from "@/lib/formatting/status";

const FIELD_LABELS: Record<string, string> = { category: "Catégorie", internalReference: "Référence interne", internal_reference: "Référence interne" };

export function TransactionDetailDialog({ orgId, id, onClose }: { orgId: string; id: string | null; onClose: () => void }) {
  const { permissions } = useOrganization();
  const qc = useQueryClient();
  const categories = useCategories(orgId, id !== null);
  const q = useQuery({
    queryKey: keys.scoped(orgId, "transactions", "detail", id), enabled: id !== null,
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/transactions/{id}", { params: { path: { orgId, id: id! } } })),
  });
  const t = q.data?.transaction;
  const canAnnotate = permissions.has("TRANSACTION_ANNOTATE");
  const [categoryId, setCategoryId] = useState("");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  // Reset the form when another transaction (or a fresher version of it) is shown.
  const sig = t ? `${t.id}|${t.categoryId ?? ""}|${t.internalReference ?? ""}` : null;
  const [syncedFor, setSyncedFor] = useState<string | null>(null);
  if (sig !== syncedFor) { setSyncedFor(sig); setCategoryId(t?.categoryId ?? ""); setReference(t?.internalReference ?? ""); setReason(""); }

  const refresh = () => qc.invalidateQueries({ queryKey: keys.scoped(orgId, "transactions") });
  const annotate = useMutation({
    mutationFn: async () => {
      // Both annotations carry the version read with the detail: a concurrent edit is reported, not overwritten.
      let version = t!.version;
      if ((t!.categoryId ?? "") !== categoryId) {
        const r = await unwrap(api.PATCH("/api/v1/organizations/{orgId}/transactions/{id}/category", { params: { path: { orgId, id: id! } }, body: { categoryId: categoryId || null, reason: reason || null, version } }));
        version = r.version;
      }
      if ((t!.internalReference ?? "") !== reference.trim()) {
        await unwrap(api.PATCH("/api/v1/organizations/{orgId}/transactions/{id}/reference", { params: { path: { orgId, id: id! } }, body: { internalReference: reference.trim() || null, reason: reason || null, version } }));
      }
    },
    onSettled: refresh,
  });
  const addComment = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/organizations/{orgId}/transactions/{id}/comments", { params: { path: { orgId, id: id! } }, body: { body: comment.trim() } })),
    onSuccess: () => { setComment(""); void refresh(); },
  });
  const dirty = t && ((t.categoryId ?? "") !== categoryId || (t.internalReference ?? "") !== reference.trim());

  return (
    <Dialog open={id !== null} onClose={onClose} wide title={t?.description ?? "Transaction"} description={t ? `${formatDate(t.bookingDate)} · ${t.accountName ?? ""}` : undefined}>
      {q.isPending ? <TableSkeleton rows={4} cols={2} /> : q.isError ? <ErrorPanel error={q.error} onRetry={() => void q.refetch()} /> : t ? (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
            <div>
              <p className="text-xs text-muted uppercase">Montant importé</p>
              <p className="k-figure text-[2.25rem] leading-tight"><Amount amountMinor={t.amountMinor} currency={t.currency} /></p>
            </div>
            <ReconciliationStatus reconciled={Boolean(t.reconciled)} />
          </div>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted">Date d&apos;opération</dt><dd className="tabular">{formatDate(t.bookingDate)}</dd></div>
            <div><dt className="text-muted">Date de valeur</dt><dd className="tabular">{formatDate(t.valueDate)}</dd></div>
            <div><dt className="text-muted">Compte</dt><dd>{t.accountName} · {SOURCE_TYPE[t.sourceType ?? "OTHER"]}</dd></div>
            <div><dt className="text-muted">Type</dt><dd>{t.transactionType ?? "Non renseigné"}</dd></div>
            <div><dt className="text-muted">Référence d&apos;origine</dt><dd><TransactionReference value={t.externalRef} /></dd></div>
            <div><dt className="text-muted">Origine</dt><dd className="text-xs">Ligne {t.sourceRowNumber} de l&apos;import <TransactionReference value={t.importJobId} label="Import" /></dd></div>
          </dl>

          <form className="grid gap-4 rounded-md border border-line p-4 sm:grid-cols-2" onSubmit={(e: FormEvent) => { e.preventDefault(); annotate.mutate(); }}>
            <p className="text-sm font-semibold text-navy sm:col-span-2">Annotations</p>
            <fieldset disabled={!canAnnotate} className="contents">
              <div className="sm:col-span-2"><FormError error={annotate.error} /></div>
              <SelectField label="Catégorie" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Sans catégorie</option>
                {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </SelectField>
              <TextField label="Référence interne" mono maxLength={140} value={reference} onChange={(e) => setReference(e.target.value)} />
              <TextField className="sm:col-span-2" label="Motif de la modification" maxLength={500} hint="Facultatif ; conservé dans l'historique." value={reason} onChange={(e) => setReason(e.target.value)} />
              {canAnnotate ? <div className="sm:col-span-2"><Button type="submit" size="sm" loading={annotate.isPending} disabled={!dirty}>Enregistrer les annotations</Button></div> : null}
            </fieldset>
          </form>

          <section>
            <h3 className="mb-2 text-sm font-semibold text-navy">Commentaires</h3>
            {(q.data.comments ?? []).length === 0 ? <p className="text-sm text-muted">Aucun commentaire.</p> : (
              <ul className="flex flex-col gap-2">
                {q.data.comments!.map((c) => <li key={c.id} className="rounded-sm bg-canvas px-3 py-2 text-sm"><p className="whitespace-pre-wrap">{c.body}</p><p className="mt-1 text-xs text-muted tabular">{formatDateTime(c.createdAt)}</p></li>)}
              </ul>
            )}
            {canAnnotate ? (
              <form className="mt-3 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (comment.trim()) addComment.mutate(); }}>
                <FormError error={addComment.error} />
                <TextAreaField label="Ajouter un commentaire" maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} />
                <div><Button type="submit" size="sm" variant="secondary" loading={addComment.isPending} disabled={!comment.trim()}>Commenter</Button></div>
              </form>
            ) : null}
          </section>

          {(q.data.changes ?? []).length > 0 ? (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-navy">Historique des annotations</h3>
              <ul className="flex flex-col divide-y divide-line text-sm">
                {q.data.changes!.map((c, i) => (
                  <li key={i} className="py-2">
                    <p><span className="font-medium">{FIELD_LABELS[c.field ?? ""] ?? c.field}</span> : <span className="text-muted line-through">{c.oldValue ?? "vide"}</span> → {c.newValue ?? "vide"}</p>
                    <p className="text-xs text-muted tabular">{formatDateTime(c.changedAt)}{c.reason ? ` · ${c.reason}` : ""}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {q.data.originalData && Object.keys(q.data.originalData).length > 0 ? (
            <details className="text-sm">
              <summary className="cursor-pointer font-medium text-forest">Données d&apos;origine du fichier</summary>
              <dl className="mt-2 grid grid-cols-[minmax(8rem,auto)_1fr] gap-x-4 gap-y-1 rounded-sm bg-canvas p-3 font-mono text-xs">
                {Object.entries(q.data.originalData).map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="break-all">{String(v ?? "")}</dd></div>)}
              </dl>
            </details>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}
