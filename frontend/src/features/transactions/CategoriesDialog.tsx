"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Pencil } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { useCategories } from "@/features/financial-data/queries";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { cx } from "@/lib/cx";
import { errorMessage } from "@/lib/errors/messages";
import { isApiError } from "@/lib/errors/api-error";
import { plural } from "@/lib/formatting/plural";

export const CATEGORY_KIND: Record<string, string> = { INCOME: "Recettes", EXPENSE: "Dépenses", ANY: "Mixte" };

type Category = Schemas["CategoryView"];

/** Moving transactions must not turn expenses into income (or the reverse): only the same usage, or "Mixte", qualifies. */
function compatible(from?: string, to?: string) {
  return from === "ANY" || to === "ANY" || from === to;
}
/** One row at a time is in edit or archive mode, so the list stays readable. */
type Mode = { id: string; kind: "edit" | "archive" } | null;

export function CategoriesDialog({ orgId, open, onClose }: { orgId: string; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const notify = useToast();
  const { permissions } = useOrganization();
  const canManage = permissions.has("CATEGORY_MANAGE");
  const [showArchived, setShowArchived] = useState(false);
  const categories = useCategories(orgId, open, showArchived);
  const [mode, setMode] = useState<Mode>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState("EXPENSE");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => qc.invalidateQueries({ queryKey: keys.scoped(orgId, "categories") });
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      await unwrap(api.POST("/api/v1/organizations/{orgId}/categories", { params: { path: { orgId } }, body: { name: name.trim(), kind } }));
      setName("");
      await refresh();
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  async function restore(c: Category) {
    try {
      await unwrap(api.POST("/api/v1/organizations/{orgId}/categories/{id}/restore", { params: { path: { orgId, id: c.id! } } }));
      await refresh(); notify({ kind: "success", text: `${c.name} restaurée.` });
    } catch (x) { notify({ kind: "error", text: errorMessage(x), traceId: isApiError(x) ? x.traceId : undefined }); }
  }
  const list = categories.data ?? [];
  const active = list.filter((c) => !c.archived);
  return (
    <Dialog open={open} onClose={() => { setMode(null); onClose(); }} title="Catégories" wide
      description="Renommer une catégorie met à jour son libellé partout. L'archiver la retire des choix sans modifier les transactions, sauf si vous les réaffectez explicitement.">
      <label className="mb-2 flex min-h-11 items-center justify-end lg:min-h-0 gap-2 text-sm text-ink">
        <input type="checkbox" className="size-4 accent-forest" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Afficher les archivées
      </label>
      <ul className="mb-5 flex max-h-80 flex-col divide-y divide-line overflow-y-auto rounded-sm border border-line">
        {list.length === 0 ? <li className="px-3 py-2 text-sm text-muted">Aucune catégorie.</li> : list.map((c) => (
          <li key={c.id} className="px-3 py-2 text-sm">
            {mode?.id === c.id && mode?.kind === "edit" ? (
              <EditRow orgId={orgId} category={c} onDone={async () => { setMode(null); await refresh(); }} onCancel={() => setMode(null)} />
            ) : (
              <div className="flex items-center gap-2">
                <span className={cx("min-w-0 flex-1 truncate", c.archived && "text-muted line-through decoration-muted/50")}>{c.name}</span>
                {c.archived ? <Badge tone="neutral" icon={false}>Archivée</Badge> : null}
                <Badge tone="neutral" icon={false}>{CATEGORY_KIND[c.kind ?? "ANY"] ?? c.kind}</Badge>
                {canManage ? (c.archived ? (
                  <Button size="sm" variant="ghost" onClick={() => void restore(c)} aria-label={`Restaurer ${c.name}`} title="Restaurer"><ArchiveRestore aria-hidden className="size-4" /></Button>
                ) : (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => setMode({ id: c.id!, kind: "edit" })} aria-label={`Modifier ${c.name}`} title="Modifier"><Pencil aria-hidden className="size-4" /></Button>
                    <Button size="sm" variant="ghost" onClick={() => setMode({ id: c.id!, kind: "archive" })} aria-label={`Archiver ${c.name}`} title="Archiver"><Archive aria-hidden className="size-4" /></Button>
                  </>
                )) : null}
              </div>
            )}
            {mode?.id === c.id && mode?.kind === "archive" ? (
              <ArchiveRow orgId={orgId} category={c} others={active.filter((o) => o.id !== c.id && compatible(c.kind, o.kind))}
                onDone={async (moved) => {
                  setMode(null); await refresh();
                  // Moved transactions changed category: their lists and reports must reload.
                  if (moved > 0) await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "transactions") });
                  notify({ kind: "success", text: moved > 0 ? `${c.name} archivée. ${moved === 1 ? "1 transaction a été réaffectée" : `${plural(moved, "transaction", "transactions")} ont été réaffectées`}.` : `${c.name} archivée.` });
                }}
                onCancel={() => setMode(null)} />
            ) : null}
          </li>
        ))}
      </ul>
      {canManage ? (
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
          <div className="sm:col-span-3"><FormError error={err} /></div>
          <TextField label="Nouvelle catégorie" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <SelectField label="Usage" value={kind} onChange={(e) => setKind(e.target.value)}>
            {Object.entries(CATEGORY_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </SelectField>
          <Button type="submit" loading={busy} disabled={!name.trim()}>Ajouter</Button>
        </form>
      ) : null}
    </Dialog>
  );
}

function EditRow({ orgId, category, onDone, onCancel }: { orgId: string; category: Category; onDone: () => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState(category.name ?? "");
  const [kind, setKind] = useState(category.kind ?? "ANY");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      await unwrap(api.PATCH("/api/v1/organizations/{orgId}/categories/{id}", {
        params: { path: { orgId, id: category.id! }, header: { "If-Match": `"${category.version ?? 0}"` } }, body: { name: name.trim(), kind } }));
      await onDone();
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={save} className="grid gap-2 sm:grid-cols-[1fr_9rem_auto_auto] sm:items-end">
      <div className="sm:col-span-4"><FormError error={err} /></div>
      <TextField label="Nom" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <SelectField label="Usage" value={kind} onChange={(e) => setKind(e.target.value)}>
        {Object.entries(CATEGORY_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </SelectField>
      <Button variant="ghost" onClick={onCancel}>Annuler</Button>
      <Button type="submit" loading={busy} disabled={!name.trim()}>Enregistrer</Button>
    </form>
  );
}

function ArchiveRow({ orgId, category, others, onDone, onCancel }: {
  orgId: string; category: Category; others: Category[]; onDone: (moved: number) => Promise<void>; onCancel: () => void;
}) {
  const [reassignTo, setReassignTo] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function archive(e: FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      const r = await unwrap(api.POST("/api/v1/organizations/{orgId}/categories/{id}/archive", {
        params: { path: { orgId, id: category.id! } }, body: { reassignTo: reassignTo || undefined, reason: reason.trim() || undefined } }));
      await onDone(r.reassignedTransactions ?? 0);
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={archive} className="mt-2 flex flex-col gap-3 rounded-sm border border-line bg-canvas p-3">
      <FormError error={err} />
      <p className="text-xs text-muted">Les dépenses brouillon ou soumises et les budgets actifs de cette catégorie doivent être traités avant l&apos;archivage. Les dépenses approuvées ou payées la conservent.</p>
      <SelectField label="Transactions de cette catégorie" value={reassignTo} onChange={(e) => setReassignTo(e.target.value)}>
        <option value="">Les laisser dans « {category.name} » (historique inchangé)</option>
        {others.map((o) => <option key={o.id} value={o.id}>Les réaffecter à « {o.name} »</option>)}
      </SelectField>
      {reassignTo ? <TextField label="Motif (consigné dans l'historique de chaque transaction)" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /> : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>Annuler</Button>
        <Button type="submit" variant="danger" loading={busy}>Archiver</Button>
      </div>
    </form>
  );
}
