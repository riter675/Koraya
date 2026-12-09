"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Landmark, Plus, Smartphone, Wallet, BookOpen, CircleHelp } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { formatDate } from "@/lib/formatting/dates";
import { SOURCE_TYPE } from "@/lib/formatting/status";
import { CURRENCIES } from "@/lib/reference-data";
import { useAccounts, useSources } from "./queries";

const ICONS = { BANK: Landmark, MOBILE_MONEY: Smartphone, PAYMENT_PROVIDER: Wallet, INTERNAL_BOOKS: BookOpen, OTHER: CircleHelp } as const;
type SourceType = keyof typeof ICONS;

export function SourcesPage() {
  const { orgId, permissions, currency } = useOrganization();
  const sources = useSources(orgId);
  const accounts = useAccounts(orgId);
  const canManage = permissions.has("SOURCE_MANAGE");
  const [newSource, setNewSource] = useState(false);
  const [accountFor, setAccountFor] = useState<string | null>(null);

  const loading = sources.isPending || accounts.isPending;
  const error = sources.error ?? accounts.error;
  return (
    <>
      <ArchitecturalSectionHeader index="D1" eyebrow="Données financières" title="Sources et comptes"
        description="Une source est un établissement ou un système (banque, mobile money, livres internes). Chaque compte a une devise ; ses relevés sont importés depuis des fichiers. KORAYA ne se connecte à aucune banque."
        actions={canManage ? <Button onClick={() => setNewSource(true)}><Plus aria-hidden className="size-4" />Nouvelle source</Button> : null} />
      <p className="mb-6 text-xs text-muted">La modification ou la suppression d&apos;une source ou d&apos;un compte n&apos;est pas encore proposée par la plateforme.</p>
      {loading ? <TableSkeleton /> : error ? <ErrorPanel error={error} onRetry={() => { void sources.refetch(); void accounts.refetch(); }} /> : sources.data!.length === 0 ? (
        <Panel><ModularEmptyState title="Aucune source déclarée" description="Déclarez votre banque ou votre opérateur mobile money, puis ajoutez-y un compte pour importer ses relevés."
          action={canManage ? <Button onClick={() => setNewSource(true)}>Déclarer une source</Button> : undefined} /></Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {sources.data!.map((s) => {
            const Icon = ICONS[(s.type ?? "OTHER") as SourceType] ?? CircleHelp;
            const list = accounts.data!.filter((a) => a.sourceId === s.id);
            return (
              <Panel key={s.id} className="flex flex-col">
                <div className="flex items-start gap-3 border-b border-line px-5 py-4">
                  <span className="flex size-9 items-center justify-center rounded-sm bg-navy text-white"><Icon aria-hidden className="size-4" /></span>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-semibold text-navy">{s.name}</h2>
                    <p className="text-xs text-muted">{SOURCE_TYPE[s.type ?? "OTHER"]} · déclarée le {formatDate(s.createdAt)}</p>
                  </div>
                  {canManage ? <Button size="sm" variant="secondary" onClick={() => setAccountFor(s.id!)}><Plus aria-hidden className="size-4" />Compte</Button> : null}
                </div>
                {list.length === 0 ? <p className="px-5 py-4 text-sm text-muted">Aucun compte.</p> : (
                  <ul className="divide-y divide-line">
                    {list.map((a) => (
                      <li key={a.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{a.name}</span>
                          <span className="font-mono text-xs text-muted">{a.identifierLast4 ? `•••• ${a.identifierLast4}` : "Sans identifiant"}</span>
                        </span>
                        <span className="rounded-xs bg-ice px-1.5 py-0.5 font-mono text-xs">{a.currency}</span>
                        <Link className="text-xs font-medium text-electric-ink hover:underline" href={`/app/${orgId}/transactions?accountId=${a.id}`}>Transactions</Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            );
          })}
        </div>
      )}
      <SourceDialog open={newSource} onClose={() => setNewSource(false)} orgId={orgId} />
      <AccountDialog sourceId={accountFor} onClose={() => setAccountFor(null)} orgId={orgId} defaultCurrency={currency} />
    </>
  );
}

function SourceDialog({ open, onClose, orgId }: { open: boolean; onClose: () => void; orgId: string }) {
  const qc = useQueryClient();
  const notify = useToast();
  const [name, setName] = useState("");
  const [type, setType] = useState<SourceType>("BANK");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      await unwrap(api.POST("/api/v1/organizations/{orgId}/sources", { params: { path: { orgId } }, body: { name: name.trim(), type } }));
      await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "sources") });
      notify({ kind: "success", text: "Source déclarée." }); setName(""); onClose();
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Nouvelle source" description="L'établissement ou le système dont proviennent vos relevés."
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button type="submit" form="src-form" loading={busy}>Déclarer</Button></>}>
      <form id="src-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError error={err} />
        <TextField label="Nom" required maxLength={120} placeholder="Ex. Banque Atlantique, Flooz, Livres comptables" value={name} onChange={(e) => setName(e.target.value)} />
        <SelectField label="Type" required value={type} onChange={(e) => setType(e.target.value as SourceType)}>
          {(Object.keys(SOURCE_TYPE) as SourceType[]).map((t) => <option key={t} value={t}>{SOURCE_TYPE[t]}</option>)}
        </SelectField>
      </form>
    </Dialog>
  );
}

function AccountDialog({ sourceId, onClose, orgId, defaultCurrency }: { sourceId: string | null; onClose: () => void; orgId: string; defaultCurrency: string }) {
  const qc = useQueryClient();
  const notify = useToast();
  const [name, setName] = useState("");
  const [cur, setCur] = useState(defaultCurrency);
  const [identifier, setIdentifier] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); if (!sourceId) return; setErr(null); setBusy(true);
    try {
      await unwrap(api.POST("/api/v1/organizations/{orgId}/accounts", { params: { path: { orgId } }, body: { sourceId, name: name.trim(), currency: cur, identifier: identifier.trim() || null } }));
      await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "accounts") });
      notify({ kind: "success", text: "Compte ajouté." }); setName(""); setIdentifier(""); onClose();
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <Dialog open={sourceId !== null} onClose={onClose} title="Nouveau compte" description="La devise du compte est définitive : tous ses relevés doivent être dans cette devise."
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button type="submit" form="acc-form" loading={busy}>Ajouter</Button></>}>
      <form id="acc-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError error={err} />
        <TextField label="Nom du compte" required maxLength={120} placeholder="Ex. Compte courant principal" value={name} onChange={(e) => setName(e.target.value)} />
        <SelectField label="Devise" required value={cur} onChange={(e) => setCur(e.target.value)}>
          {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
        </SelectField>
        <TextField label="Numéro de compte ou de téléphone" mono hint="Facultatif. Seuls les 4 derniers caractères sont conservés, pour reconnaître le compte." value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="off" />
      </form>
    </Dialog>
  );
}
