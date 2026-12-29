"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable, Panel } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { TextField } from "@/components/ui/Field";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { errorMessage } from "@/lib/errors/messages";
import { isApiError } from "@/lib/errors/api-error";
import { formatDate, formatRelative } from "@/lib/formatting/dates";
import { PERMISSION_LABELS, type Permission } from "@/lib/permissions";
import { useDeveloperCatalog } from "./queries";
import { SecretReveal } from "./SecretReveal";
import { plural } from "@/lib/formatting/plural";

type Key = Schemas["ApiKeyView"];
const KEY_STATUS: Record<string, { label: string; tone: "success" | "neutral" | "warning" }> = {
  ACTIVE: { label: "Active", tone: "success" }, REVOKED: { label: "Révoquée", tone: "neutral" }, EXPIRED: { label: "Expirée", tone: "warning" },
};

export function ApiKeysPage() {
  const { orgId } = useOrganization();
  const qc = useQueryClient();
  const notify = useToast();
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<Key | null>(null);
  const q = useQuery({ queryKey: keys.scoped(orgId, "api-keys"), queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/api-keys", { params: { path: { orgId } } })) });
  async function revoke(k: Key) {
    try {
      await unwrap(api.DELETE("/api/v1/organizations/{orgId}/api-keys/{id}", { params: { path: { orgId, id: k.id! } } }));
      notify({ kind: "success", text: `Clé « ${k.name} » révoquée.` });
      setRevoking(null);
      await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "api-keys") });
    } catch (e) { notify({ kind: "error", text: errorMessage(e), traceId: isApiError(e) ? e.traceId : undefined }); }
  }
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Développeurs" title="Clés d'API"
        description="Accès machine à l'API, limité aux permissions choisies (jamais plus que les vôtres). Une clé révoquée cesse de fonctionner immédiatement."
        actions={<Button onClick={() => setCreating(true)}><Plus aria-hidden className="size-4" />Nouvelle clé</Button>} />
      <Panel>
        {q.isPending ? <TableSkeleton /> : q.isError ? <div className="p-4"><ErrorPanel error={q.error} onRetry={() => void q.refetch()} /></div> : q.data.length === 0 ? (
          <ModularEmptyState title="Aucune clé d'API" description="Créez une clé pour connecter un outil interne ou un script à KORAYA. Chaque clé a des droits limités et une date d'expiration." action={<Button variant="secondary" onClick={() => setCreating(true)}><Plus aria-hidden className="size-4" />Créer une première clé</Button>} />
        ) : (
          <DataTable<Key> caption="Clés d'API" rows={q.data} rowKey={(k) => k.id!} columns={[
            { key: "name", header: "Nom", cell: (k) => <span className="flex items-center gap-2 font-medium text-navy"><KeyRound aria-hidden className="size-4 text-muted" />{k.name}</span> },
            { key: "prefix", header: "Préfixe", cell: (k) => <code className="font-mono text-xs">{k.prefix}…</code> },
            { key: "scopes", header: "Permissions", secondary: true, cell: (k) => <span className="text-xs text-muted">{plural(k.scopes?.length ?? 0, "permission", "permissions")}</span> },
            { key: "used", header: "Dernière utilisation", secondary: true, cell: (k) => <span className="text-xs">{k.lastUsedAt ? formatRelative(k.lastUsedAt) : "Jamais"}</span> },
            { key: "exp", header: "Expiration", cell: (k) => <span className="text-xs tabular">{formatDate(k.expiresAt?.slice(0, 10))}</span> },
            { key: "status", header: "État", cell: (k) => { const s = KEY_STATUS[k.status ?? ""] ?? { label: k.status ?? "Inconnu", tone: "neutral" as const }; return <Badge tone={s.tone}>{s.label}</Badge>; } },
            { key: "act", header: <span className="sr-only">Actions</span>, align: "right", cell: (k) => k.status === "ACTIVE" ? <Button size="sm" variant="ghost" onClick={() => setRevoking(k)}>Révoquer</Button> : null },
          ]} />
        )}
      </Panel>
      <CreateKeyDialog open={creating} orgId={orgId} onClose={() => setCreating(false)} onCreated={(s) => { setCreating(false); setSecret(s); void qc.invalidateQueries({ queryKey: keys.scoped(orgId, "api-keys") }); }} />
      <SecretReveal secret={secret} title="Clé d'API créée" onClose={() => setSecret(null)} />
      <Dialog open={revoking !== null} onClose={() => setRevoking(null)} title="Révoquer la clé ?"
        description="Les intégrations qui utilisent cette clé perdront l’accès immédiatement. Cette action est définitive."
        footer={<><Button variant="ghost" onClick={() => setRevoking(null)}>Annuler</Button><Button variant="danger" onClick={() => revoking && void revoke(revoking)}>Révoquer</Button></>} />
    </>
  );
}

function CreateKeyDialog({ open, orgId, onClose, onCreated }: { open: boolean; orgId: string; onClose: () => void; onCreated: (secret: string) => void }) {
  const { permissions } = useOrganization();
  const catalog = useDeveloperCatalog();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>([]);
  const [days, setDays] = useState("90");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  // Offer only what the backend allows for machines AND what the current member holds (it would refuse the rest).
  const grantable = (catalog.data?.scopes ?? []).filter((s) => permissions.has(s as Permission));
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      const r = await unwrap(api.POST("/api/v1/organizations/{orgId}/api-keys", { params: { path: { orgId } }, body: { name: name.trim(), scopes, expiresInDays: Number(days) } }));
      setName(""); setScopes([]);
      onCreated(r.secret ?? "");
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Nouvelle clé d'API" wide
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button type="submit" form="key-form" loading={busy} disabled={!name.trim() || scopes.length === 0}>Créer la clé</Button></>}>
      <form id="key-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError error={err} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Nom" required maxLength={100} placeholder="Export comptable nocturne" value={name} onChange={(e) => setName(e.target.value)} />
          <TextField label="Validité (jours)" type="number" min={1} max={365} required value={days} onChange={(e) => setDays(e.target.value)} hint="Entre 1 et 365 jours." />
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-navy">Permissions accordées <span className="font-normal text-muted">({scopes.length === 0 ? "aucune" : scopes.length === 1 ? "1 choisie" : `${scopes.length} choisies`})</span></legend>
          {catalog.isPending ? <p className="text-sm text-muted">Chargement…</p> : (
            <div className="grid max-h-64 gap-1 overflow-y-auto rounded-sm border border-line p-3 sm:grid-cols-2">
              {grantable.map((s) => (
                <label key={s} className="flex items-start gap-2 text-sm max-lg:py-3">
                  <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-forest" checked={scopes.includes(s)} onChange={(e) => setScopes(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} />
                  <span>{PERMISSION_LABELS[s as Permission] ?? s}<code className="block font-mono text-2xs text-muted">{s}</code></span>
                </label>
              ))}
            </div>
          )}
          <p className="mt-1 text-xs text-muted">Principe du moindre privilège : n&apos;accordez que ce dont l&apos;intégration a besoin.</p>
        </fieldset>
      </form>
    </Dialog>
  );
}
