"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Power, RefreshCw, RotateCw, Send, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable, Panel } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { Pagination } from "@/components/ui/Pagination";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { errorMessage } from "@/lib/errors/messages";
import { isApiError } from "@/lib/errors/api-error";
import { formatDateTime } from "@/lib/formatting/dates";
import { DELIVERY_STATUS, statusOf } from "@/lib/formatting/status";
import { SecretReveal } from "./SecretReveal";
import { EVENT_LABELS, EventPicker, WebhookStatus } from "./WebhooksPage";
import { plural } from "@/lib/formatting/plural";

type Delivery = Schemas["DeliveryView"];

export function WebhookDetail() {
  const { webhookId } = useParams<{ webhookId: string }>();
  const { orgId } = useOrganization();
  const router = useRouter();
  const qc = useQueryClient();
  const notify = useToast();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [secret, setSecret] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"delete" | "rotate" | null>(null);
  const [editing, setEditing] = useState(false);
  const path = { orgId, id: webhookId };
  const w = useQuery({ queryKey: keys.scoped(orgId, "webhooks", webhookId), queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/webhooks/{id}", { params: { path } })) });
  const d = useQuery({
    queryKey: keys.scoped(orgId, "webhooks", webhookId, "deliveries", status, page),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/webhooks/{id}/deliveries", { params: { path, query: { status: status || undefined, page, size: 25 } } })),
    placeholderData: (p) => p,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: keys.scoped(orgId, "webhooks") });
  async function run(fn: () => Promise<unknown>, ok: string) {
    try { await fn(); notify({ kind: "success", text: ok }); await refresh(); }
    catch (e) { notify({ kind: "error", text: errorMessage(e), traceId: isApiError(e) ? e.traceId : undefined }); }
  }

  if (w.isPending) return <TableSkeleton />;
  if (w.isError) return <ErrorPanel error={w.error} onRetry={() => void w.refetch()} />;
  const hook = w.data;
  const active = hook.status === "ACTIVE";
  const toggle = () => run(() => unwrap(api.PATCH("/api/v1/organizations/{orgId}/webhooks/{id}", { params: { path, header: { "If-Match": String(hook.version ?? "") } }, body: { status: active ? "DISABLED" : "ACTIVE" } })), active ? "Webhook désactivé." : "Webhook réactivé.");
  return (
    <>
      <Link href={`/app/${orgId}/developers/webhooks`} className="mb-4 inline-flex items-center gap-1 text-sm text-forest hover:underline"><ArrowLeft aria-hidden className="size-4" />Webhooks</Link>
      <ArchitecturalSectionHeader eyebrow="Webhook" title={hook.url ?? "Webhook"}
        description={<span className="inline-flex flex-wrap items-center gap-2"><WebhookStatus w={hook} />{hook.description ? <span>{hook.description}</span> : null}{hook.disabledReason ? <span className="text-warning">{disabledReasonLabel(hook.disabledReason)}</span> : null}</span>}
        actions={<>
          <Button variant="secondary" disabled={!active} onClick={() => void run(() => unwrap(api.POST("/api/v1/organizations/{orgId}/webhooks/{id}/ping", { params: { path } })), "Événement de test mis en file d'envoi.")}><Send aria-hidden className="size-4" />Tester</Button>
          <Button variant="secondary" onClick={() => setEditing(true)}>Modifier</Button>
          <Button variant="secondary" onClick={() => void toggle()}><Power aria-hidden className="size-4" />{active ? "Désactiver" : "Réactiver"}</Button>
          <Button variant="ghost" onClick={() => setConfirm("rotate")}><RotateCw aria-hidden className="size-4" />Nouveau secret</Button>
          <Button variant="ghost" onClick={() => setConfirm("delete")}><Trash2 aria-hidden className="size-4" />Supprimer</Button>
        </>} />
      <Panel className="mb-6 p-5">
        <h2 className="mb-2 text-sm font-semibold text-navy">Événements abonnés</h2>
        <ul className="flex flex-wrap gap-2">{hook.eventTypes?.map((t) => <li key={t}><Badge tone="neutral">{EVENT_LABELS[t] ?? t}</Badge></li>)}</ul>
        <p className="mt-3 text-xs text-muted">{plural(hook.consecutiveFailures ?? 0, "échec consécutif", "échecs consécutifs")} · créé le {formatDateTime(hook.createdAt)}</p>
      </Panel>
      <div className="mb-3 flex items-end justify-between gap-3">
        <h2 className="text-lg font-bold text-navy">Envois</h2>
        <div className="flex items-end gap-2">
          <SelectField label="État" className="w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
            <option value="">Tous</option>
            {Object.entries(DELIVERY_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </SelectField>
          <Button variant="ghost" aria-label="Actualiser" onClick={() => void d.refetch()}><RefreshCw aria-hidden className="size-4" /></Button>
        </div>
      </div>
      <Panel>
        {d.isPending ? <TableSkeleton /> : d.isError ? <div className="p-4"><ErrorPanel error={d.error} /></div> : (d.data.items ?? []).length === 0 ? (
          <ModularEmptyState title="Aucun envoi" description="Les envois apparaissent ici dès qu'un événement abonné se produit, ou après un test." />
        ) : (
          <>
            <DataTable<Delivery> caption="Envois du webhook" rows={d.data.items ?? []} rowKey={(x) => x.id!} columns={[
              { key: "event", header: "Événement", cell: (x) => <span>{EVENT_LABELS[x.eventType ?? ""] ?? x.eventType}<code className="block font-mono text-[11px] text-muted">{x.eventType}</code></span> },
              { key: "status", header: "État", cell: (x) => { const s = statusOf(DELIVERY_STATUS, x.status); return <Badge tone={s.tone}>{s.label}</Badge>; } },
              { key: "attempts", header: "Tentatives", align: "right", cell: (x) => <span className="tabular">{x.attempts}</span> },
              { key: "last", header: "Dernière réponse", secondary: true, cell: (x) => <span className="text-xs">{x.lastStatusCode ? `HTTP ${x.lastStatusCode}` : ""}{x.lastError ? <span className="block max-w-xs truncate text-muted" title={x.lastError}>{x.lastError}</span> : null}</span> },
              { key: "when", header: "Date", cell: (x) => <span className="text-xs tabular">{formatDateTime(x.deliveredAt ?? x.lastAttemptAt ?? x.createdAt)}</span> },
              { key: "act", header: <span className="sr-only">Actions</span>, align: "right", cell: (x) => (x.status === "FAILED" || x.status === "DEAD") && active ? (
                <Button size="sm" variant="ghost" onClick={() => void run(() => unwrap(api.POST("/api/v1/organizations/{orgId}/webhooks/{id}/deliveries/{deliveryId}/redeliver", { params: { path: { ...path, deliveryId: x.id! } } })), "Nouvel envoi programmé.")}>Renvoyer</Button>
              ) : null },
            ]} />
            <Pagination page={d.data.page ?? 0} totalPages={d.data.totalPages ?? 0} totalItems={d.data.totalItems ?? 0} size={d.data.size ?? 25} onPage={setPage} />
          </>
        )}
      </Panel>
      <EditDialog open={editing} hook={hook} orgId={orgId} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void refresh(); }} />
      <Dialog open={confirm === "rotate"} onClose={() => setConfirm(null)} title="Générer un nouveau secret ?"
        description="L'ancien secret cesse d'être utilisé pour signer les envois. Mettez à jour votre récepteur sans délai."
        footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>Annuler</Button><Button onClick={async () => {
          setConfirm(null);
          try { const r = await unwrap(api.POST("/api/v1/organizations/{orgId}/webhooks/{id}/rotate-secret", { params: { path } })); setSecret(r.secret ?? ""); }
          catch (e) { notify({ kind: "error", text: errorMessage(e), traceId: isApiError(e) ? e.traceId : undefined }); }
        }}>Générer</Button></>} />
      <Dialog open={confirm === "delete"} onClose={() => setConfirm(null)} title="Supprimer ce webhook ?"
        description="Plus aucun événement ne sera envoyé à cette URL. Cette action est définitive."
        footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>Annuler</Button><Button variant="danger" onClick={async () => {
          setConfirm(null);
          await run(() => unwrap(api.DELETE("/api/v1/organizations/{orgId}/webhooks/{id}", { params: { path } })), "Webhook supprimé.");
          router.replace(`/app/${orgId}/developers/webhooks`);
        }}>Supprimer</Button></>} />
      <SecretReveal secret={secret} title="Nouveau secret de signature" onClose={() => setSecret(null)} />
    </>
  );
}

function EditDialog({ open, hook, orgId, onClose, onSaved }: { open: boolean; hook: Schemas["WebhookView"]; orgId: string; onClose: () => void; onSaved: () => void }) {
  const [url, setUrl] = useState(hook.url ?? "");
  const [description, setDescription] = useState(hook.description ?? "");
  const [events, setEvents] = useState<string[]>(hook.eventTypes ?? []);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} title="Modifier le webhook" wide
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button type="submit" form="webhook-edit" loading={busy} disabled={events.length === 0}>Enregistrer</Button></>}>
      <form id="webhook-edit" className="flex flex-col gap-4" onSubmit={async (e) => {
        e.preventDefault(); setErr(null); setBusy(true);
        try {
          await unwrap(api.PATCH("/api/v1/organizations/{orgId}/webhooks/{id}", { params: { path: { orgId, id: hook.id! }, header: { "If-Match": String(hook.version ?? "") } }, body: { url: url.trim(), description: description.trim() || null, eventTypes: events } }));
          onSaved();
        } catch (x) { setErr(x); } finally { setBusy(false); }
      }}>
        <FormError error={err} />
        <TextField label="URL de destination" type="url" mono required value={url} onChange={(e) => setUrl(e.target.value)} error={isApiError(err) ? err.fieldErrors.url : undefined} />
        <TextField label="Description" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
        <EventPicker value={events} onChange={setEvents} />
      </form>
    </Dialog>
  );
}

/** The backend stores English reasons (WebhookService, WebhookDeliveryHandler); the known ones are shown in French. */
function disabledReasonLabel(reason: string): string {
  if (reason === "Disabled by a user") return "Désactivé manuellement.";
  const auto = /^Disabled after (\d+) consecutive failed attempts$/.exec(reason);
  if (auto) return `Désactivé automatiquement après ${auto[1]} échecs consécutifs.`;
  return `Motif : ${reason}`;
}
