"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Pencil, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { TransactionReference } from "@/components/finance/TransactionReference";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable, Panel } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { Pagination } from "@/components/ui/Pagination";
import { SearchForm } from "@/components/ui/SearchForm";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { useUrlState } from "@/lib/useUrlState";

type Supplier = Schemas["SupplierView"];

export function SuppliersPage() {
  const { orgId, permissions } = useOrganization();
  const qc = useQueryClient();
  const notify = useToast();
  const { state, set, page } = useUrlState(["q", "archived"] as const);
  const [archiving, setArchiving] = useState<Supplier | null>(null);
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);
  const canManage = permissions.has("SUPPLIER_MANAGE");
  const q = useQuery({
    queryKey: keys.scoped(orgId, "suppliers", state, page),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/suppliers", { params: { path: { orgId }, query: { q: state.q || undefined, includeArchived: state.archived === "true" || undefined, page, size: 25 } } })),
    placeholderData: (p) => p,
  });
  async function archive(s: Supplier) {
    await unwrap(api.DELETE("/api/v1/organizations/{orgId}/suppliers/{id}", { params: { path: { orgId, id: s.id! } } }));
    notify({ kind: "success", text: `${s.name} archivé.` });
    await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "suppliers") });
  }
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Dépenses" title="Fournisseurs"
        description="Annuaire des fournisseurs de l'organisation. Un fournisseur archivé reste visible dans l'historique des dépenses."
        actions={canManage ? <Button onClick={() => setEditing("new")}><Plus aria-hidden className="size-4" />Nouveau fournisseur</Button> : null} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchForm value={state.q} onSearch={(text) => set({ q: text || null })} placeholder="Nom ou identifiant fiscal" className="w-full sm:w-96" />
        <label className="flex h-11 items-center gap-2 text-sm lg:h-10">
          <input type="checkbox" className="size-4 accent-forest" checked={state.archived === "true"} onChange={(e) => set({ archived: e.target.checked ? "true" : null })} />Inclure les archivés
        </label>
      </div>
      <Panel>
        {q.isPending ? <TableSkeleton /> : q.isError ? <div className="p-4"><ErrorPanel error={q.error} onRetry={() => void q.refetch()} /></div> : (q.data.items ?? []).length === 0 ? (
          state.q ? <ModularEmptyState title="Aucun fournisseur ne correspond" description={`Rien pour « ${state.q} ». Vérifiez l'orthographe, ou incluez les fournisseurs archivés.`}
            action={<Button variant="secondary" onClick={() => set({ q: null })}>Effacer la recherche</Button>} />
          : <ModularEmptyState title="Aucun fournisseur" description="Ajoutez vos fournisseurs pour les rattacher aux dépenses." action={canManage ? <Button onClick={() => setEditing("new")}>Ajouter un fournisseur</Button> : undefined} />
        ) : (
          <>
            <DataTable<Supplier> caption="Fournisseurs" rows={q.data.items ?? []} rowKey={(s) => s.id!}
              columns={[
                { key: "name", header: "Nom", cell: (s) => <span className="font-medium text-navy">{s.name} {s.archived ? <Badge tone="neutral">Archivé</Badge> : null}</span> },
                { key: "tax", header: "Identifiant fiscal", cell: (s) => <TransactionReference value={s.taxId} label="Identifiant fiscal" /> },
                { key: "contact", header: "Contact", secondary: true, cell: (s) => <span className="text-muted">{[s.email, s.phone].filter(Boolean).join(" · ") || "Aucun contact"}</span> },
                { key: "actions", header: <span className="sr-only">Actions</span>, align: "right", cell: (s) => canManage && !s.archived ? (
                  <span className="inline-flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(s)} aria-label={`Modifier ${s.name}`}><Pencil aria-hidden className="size-4" /></Button>
                    <Button size="sm" variant="ghost" onClick={() => setArchiving(s)} aria-label={`Archiver ${s.name}`}><Archive aria-hidden className="size-4" /></Button>
                  </span>
                ) : null },
              ]} />
            <Pagination page={q.data.page ?? 0} totalPages={q.data.totalPages ?? 0} totalItems={q.data.totalItems ?? 0} size={q.data.size ?? 25} onPage={(p) => set({ page: p })} />
          </>
        )}
      </Panel>
      <ConfirmDialog open={archiving !== null} onClose={() => setArchiving(null)} onConfirm={() => archive(archiving!)} title="Archiver le fournisseur" confirmLabel="Archiver" tone="danger">
        <p className="font-medium text-navy">{archiving?.name}</p>
        <p>Il ne sera plus proposé dans les nouvelles dépenses. Les dépenses déjà enregistrées gardent son nom.</p>
      </ConfirmDialog>
      <SupplierDialog orgId={orgId} supplier={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function SupplierDialog({ orgId, supplier, onClose }: { orgId: string; supplier: Supplier | "new" | null; onClose: () => void }) {
  const qc = useQueryClient();
  const notify = useToast();
  const existing = supplier && supplier !== "new" ? supplier : null;
  const [v, setV] = useState({ name: "", taxId: "", email: "", phone: "", notes: "" });
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const id = existing?.id ?? (supplier === "new" ? "new" : null);
  if (id !== loadedFor) {
    setLoadedFor(id);
    setV({ name: existing?.name ?? "", taxId: existing?.taxId ?? "", email: existing?.email ?? "", phone: existing?.phone ?? "", notes: existing?.notes ?? "" });
    setErr(null);
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true);
    const body = { name: v.name.trim(), taxId: v.taxId.trim() || null, email: v.email.trim() || null, phone: v.phone.trim() || null, notes: v.notes.trim() || null };
    try {
      if (existing) await unwrap(api.PATCH("/api/v1/organizations/{orgId}/suppliers/{id}", { params: { path: { orgId, id: existing.id! }, header: { "If-Match": String(existing.version ?? "") } }, body }));
      else await unwrap(api.POST("/api/v1/organizations/{orgId}/suppliers", { params: { path: { orgId } }, body }));
      await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "suppliers") });
      notify({ kind: "success", text: existing ? "Fournisseur modifié." : "Fournisseur ajouté." });
      onClose();
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  const s = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  return (
    <Dialog open={supplier !== null} onClose={onClose} title={existing ? `Modifier ${existing.name}` : "Nouveau fournisseur"}
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button type="submit" form="supplier-form" loading={busy}>Enregistrer</Button></>}>
      <form id="supplier-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {err ? <div className="sm:col-span-2"><FormError error={err} /></div> : null}
        <TextField className="sm:col-span-2" label="Nom" required maxLength={160} value={v.name} onChange={s("name")} />
        <TextField label="Identifiant fiscal" mono maxLength={40} value={v.taxId} onChange={s("taxId")} />
        <TextField label="Téléphone" type="tel" maxLength={20} value={v.phone} onChange={s("phone")} />
        <TextField className="sm:col-span-2" label="E-mail" type="email" maxLength={254} value={v.email} onChange={s("email")} />
        <TextAreaField className="sm:col-span-2" label="Notes" maxLength={1000} value={v.notes} onChange={s("notes")} />
      </form>
    </Dialog>
  );
}
