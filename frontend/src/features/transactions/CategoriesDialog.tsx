"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { useCategories } from "@/features/financial-data/queries";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";

export const CATEGORY_KIND: Record<string, string> = { INCOME: "Recettes", EXPENSE: "Dépenses", ANY: "Mixte" };

export function CategoriesDialog({ orgId, open, onClose }: { orgId: string; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const categories = useCategories(orgId, open);
  const [name, setName] = useState("");
  const [kind, setKind] = useState("EXPENSE");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      await unwrap(api.POST("/api/v1/organizations/{orgId}/categories", { params: { path: { orgId } }, body: { name: name.trim(), kind } }));
      setName("");
      await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "categories") });
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Catégories" description="Le renommage et la suppression de catégories ne sont pas encore proposés par la plateforme.">
      <ul className="mb-5 flex max-h-64 flex-col divide-y divide-line overflow-y-auto rounded-sm border border-line">
        {(categories.data ?? []).length === 0 ? <li className="px-3 py-2 text-sm text-muted">Aucune catégorie.</li> : categories.data!.map((c) => (
          <li key={c.id} className="flex items-center justify-between px-3 py-2 text-sm"><span>{c.name}</span><Badge tone="neutral" icon={false}>{CATEGORY_KIND[c.kind ?? "ANY"] ?? c.kind}</Badge></li>
        ))}
      </ul>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
        <div className="sm:col-span-3"><FormError error={err} /></div>
        <TextField label="Nouvelle catégorie" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <SelectField label="Usage" value={kind} onChange={(e) => setKind(e.target.value)}>
          {Object.entries(CATEGORY_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </SelectField>
        <Button type="submit" loading={busy} disabled={!name.trim()}>Ajouter</Button>
      </form>
    </Dialog>
  );
}
