"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Webhook } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { TextField } from "@/components/ui/Field";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { isApiError } from "@/lib/errors/api-error";
import { useDeveloperCatalog } from "./queries";
import { SecretReveal } from "./SecretReveal";
import { plural } from "@/lib/formatting/plural";

export const EVENT_LABELS: Record<string, string> = {
  "import.completed": "Import terminé", "import.rejected": "Import rejeté",
  "expense.submitted": "Dépense soumise", "expense.approved": "Dépense approuvée", "expense.rejected": "Dépense rejetée", "expense.paid": "Paiement de dépense enregistré",
  "reconciliation.match.confirmed": "Rapprochement confirmé",
};

export function WebhookStatus({ w }: { w: Schemas["WebhookView"] }) {
  return w.status === "ACTIVE" ? <Badge tone="success">Actif</Badge> : <Badge tone="warning">Désactivé</Badge>;
}

export function WebhooksPage() {
  const { orgId } = useOrganization();
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const q = useQuery({ queryKey: keys.scoped(orgId, "webhooks"), queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/webhooks", { params: { path: { orgId } } })) });
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Développeurs" title="Webhooks"
        description="Notifications HTTPS signées envoyées à vos systèmes lors d'événements. Chaque envoi est signé avec un secret propre au point de terminaison ; les échecs sont retentés puis le point est désactivé."
        actions={<Button onClick={() => setCreating(true)}><Plus aria-hidden className="size-4" />Nouveau webhook</Button>} />
      {q.isPending ? <TableSkeleton /> : q.isError ? <ErrorPanel error={q.error} onRetry={() => void q.refetch()} /> : q.data.length === 0 ? (
        <Panel><ModularEmptyState title="Aucun webhook" description="Déclarez une URL HTTPS pour être prévenu automatiquement des événements de l'organisation (dépense approuvée, import terminé…)." action={<Button variant="secondary" onClick={() => setCreating(true)}><Plus aria-hidden className="size-4" />Déclarer un webhook</Button>} /></Panel>
      ) : (
        <Panel>
          <ul className="divide-y divide-line">
            {q.data.map((w) => (
              <li key={w.id}>
                <Link href={`/app/${orgId}/developers/webhooks/${w.id}`} className="grid gap-2 px-5 py-4 hover:bg-canvas sm:grid-cols-[1fr_auto] sm:items-center">
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 font-mono text-sm text-navy"><Webhook aria-hidden className="size-4 shrink-0 text-muted" /><span className="truncate">{w.url}</span></span>
                    <span className="mt-1 block text-xs text-muted">{w.description ? `${w.description} · ` : ""}{plural(w.eventTypes?.length ?? 0, "événement suivi", "événements suivis")}{(w.consecutiveFailures ?? 0) > 0 ? ` · ${plural(w.consecutiveFailures ?? 0, "échec consécutif", "échecs consécutifs")}` : ""}</span>
                  </span>
                  <WebhookStatus w={w} />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <WebhookDialog open={creating} orgId={orgId} onClose={() => setCreating(false)} onCreated={(s) => { setCreating(false); setSecret(s); void qc.invalidateQueries({ queryKey: keys.scoped(orgId, "webhooks") }); }} />
      <SecretReveal secret={secret} title="Secret de signature du webhook" onClose={() => setSecret(null)} />
    </>
  );
}

export function EventPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const catalog = useDeveloperCatalog();
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-navy">Événements</legend>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {(catalog.data?.eventTypes ?? []).map((t) => (
          <label key={t} className="flex items-start gap-2 text-sm max-lg:py-3">
            <input type="checkbox" className="mt-0.5 size-4 accent-forest" checked={value.includes(t)} onChange={(e) => onChange(e.target.checked ? [...value, t] : value.filter((x) => x !== t))} />
            <span>{EVENT_LABELS[t] ?? t}<code className="block font-mono text-[11px] text-muted">{t}</code></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function WebhookDialog({ open, orgId, onClose, onCreated }: { open: boolean; orgId: string; onClose: () => void; onCreated: (secret: string) => void }) {
  const [url, setUrl] = useState("https://");
  const [description, setDescription] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const urlError = isApiError(err) ? err.fieldErrors.url : undefined;
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      const r = await unwrap(api.POST("/api/v1/organizations/{orgId}/webhooks", { params: { path: { orgId } }, body: { url: url.trim(), description: description.trim() || null, eventTypes: events } }));
      setUrl("https://"); setDescription(""); setEvents([]);
      onCreated(r.secret ?? "");
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Nouveau webhook" wide
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button type="submit" form="webhook-form" loading={busy} disabled={events.length === 0 || !url.startsWith("https://")}>Créer</Button></>}>
      <form id="webhook-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError error={err} />
        <TextField label="URL de destination" type="url" mono required maxLength={2048} value={url} onChange={(e) => setUrl(e.target.value)} error={urlError}
          hint="HTTPS uniquement. Les adresses privées ou internes sont refusées par la plateforme." />
        <TextField label="Description" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
        <EventPicker value={events} onChange={setEvents} />
      </form>
    </Dialog>
  );
}
