"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, BookOpen, CircleHelp, Landmark, Pencil, Plus, Smartphone, Wallet } from "lucide-react";
import Link from "next/link";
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
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { cx } from "@/lib/cx";
import { formatDate } from "@/lib/formatting/dates";
import { SOURCE_TYPE } from "@/lib/formatting/status";
import { CURRENCIES } from "@/lib/reference-data";
import { useAccounts, useSources } from "./queries";

const ICONS = { BANK: Landmark, MOBILE_MONEY: Smartphone, PAYMENT_PROVIDER: Wallet, INTERNAL_BOOKS: BookOpen, OTHER: CircleHelp } as const;
type SourceType = keyof typeof ICONS;

type Source = Schemas["SourceView"];
type Account = Schemas["AccountView"];
type Pending =
  | { kind: "archive-source" | "restore-source"; item: Source }
  | { kind: "archive-account" | "restore-account"; item: Account };

export function SourcesPage() {
  const { orgId, permissions, currency } = useOrganization();
  const qc = useQueryClient();
  const notify = useToast();
  const [showArchived, setShowArchived] = useState(false);
  const sources = useSources(orgId, true, showArchived);
  const accounts = useAccounts(orgId, true, showArchived);
  const canManage = permissions.has("SOURCE_MANAGE");
  const [newSource, setNewSource] = useState(false);
  const [accountFor, setAccountFor] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<Source | null>(null);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  async function refresh() {
    await Promise.all([qc.invalidateQueries({ queryKey: keys.scoped(orgId, "sources") }), qc.invalidateQueries({ queryKey: keys.scoped(orgId, "accounts") })]);
  }
  async function run(p: Pending) {
    const path = { orgId, id: p.item.id! };
    if (p.kind === "archive-source") await unwrap(api.DELETE("/api/v1/organizations/{orgId}/sources/{id}", { params: { path } }));
    if (p.kind === "restore-source") await unwrap(api.POST("/api/v1/organizations/{orgId}/sources/{id}/restore", { params: { path } }));
    if (p.kind === "archive-account") await unwrap(api.DELETE("/api/v1/organizations/{orgId}/accounts/{id}", { params: { path } }));
    if (p.kind === "restore-account") await unwrap(api.POST("/api/v1/organizations/{orgId}/accounts/{id}/restore", { params: { path } }));
    await refresh();
    notify({ kind: "success", text: p.kind.startsWith("archive") ? `${p.item.name} archivé.` : `${p.item.name} restauré.` });
  }

  const loading = sources.isPending || accounts.isPending;
  const error = sources.error ?? accounts.error;
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Données financières" title="Sources et comptes"
        description="Une source est un établissement ou un système (banque, mobile money, livres internes). Chaque compte a une devise ; ses relevés sont importés depuis des fichiers. KORAYA ne se connecte à aucune banque."
        actions={canManage ? <Button onClick={() => setNewSource(true)}><Plus aria-hidden className="size-4" />Nouvelle source</Button> : null} />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-xs text-muted">Archiver un compte conserve toutes ses transactions et son historique : seuls les nouveaux imports sont refusés. Le type d&apos;une source et la devise d&apos;un compte ne se modifient pas.</p>
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink lg:min-h-0">
          <input type="checkbox" className="size-4 accent-forest" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Afficher les archivés
        </label>
      </div>
      {loading ? <TableSkeleton /> : error ? <ErrorPanel error={error} onRetry={() => { void sources.refetch(); void accounts.refetch(); }} /> : sources.data!.length === 0 ? (
        <Panel><ModularEmptyState title="Aucune source déclarée" description="Déclarez votre banque ou votre opérateur mobile money, puis ajoutez-y un compte pour importer ses relevés."
          action={canManage ? <Button onClick={() => setNewSource(true)}>Déclarer une source</Button> : undefined} /></Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {sources.data!.map((s) => {
            const Icon = ICONS[(s.type ?? "OTHER") as SourceType] ?? CircleHelp;
            const list = accounts.data!.filter((a) => a.sourceId === s.id);
            return (
              <Panel key={s.id} className={cx("flex min-w-0 flex-col", s.archived && "border-dashed")}>
                <div className="flex flex-wrap items-start gap-3 border-b border-line px-5 py-4">
                  <span className={cx("flex size-9 shrink-0 items-center justify-center rounded-sm text-on-strong", s.archived ? "bg-muted" : "bg-strong")}><Icon aria-hidden className="size-4" /></span>
                  <div className="min-w-[10rem] flex-1">
                    <h2 className="flex items-center gap-2 font-semibold text-navy"><span className="truncate">{s.name}</span>{s.archived ? <Badge tone="neutral">Archivée</Badge> : null}</h2>
                    <p className="text-xs text-muted">{SOURCE_TYPE[s.type ?? "OTHER"]} · déclarée le {formatDate(s.createdAt)}</p>
                  </div>
                  {canManage ? (s.archived ? (
                    <Button size="sm" variant="secondary" onClick={() => setPending({ kind: "restore-source", item: s })}><ArchiveRestore aria-hidden className="size-4" />Restaurer</Button>
                  ) : (
                    <div className="ml-auto flex items-center gap-1">
                      <Button size="sm" variant="secondary" onClick={() => setAccountFor(s.id!)}><Plus aria-hidden className="size-4" />Compte</Button>
                      <Button size="sm" variant="ghost" onClick={() => setRenaming(s)} aria-label={`Renommer ${s.name}`} title="Renommer"><Pencil aria-hidden className="size-4" /></Button>
                      <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "archive-source", item: s })} aria-label={`Archiver ${s.name}`} title="Archiver"><Archive aria-hidden className="size-4" /></Button>
                    </div>
                  )) : null}
                </div>
                {list.length === 0 ? <p className="px-5 py-4 text-sm text-muted">{canManage && !s.archived ? "Aucun compte pour l'instant. Ajoutez-en un avec le bouton « + Compte » pour pouvoir importer ses relevés." : "Aucun compte."}</p> : (
                  <ul className="divide-y divide-line">
                    {list.map((a) => (
                      <li key={a.id} className={cx("flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm", a.archived && "text-muted")}>
                        <span className="min-w-[10rem] flex-1 max-sm:basis-[70%]">
                          <span className="flex items-center gap-2 font-medium"><span className="truncate">{a.name}</span>{a.archived ? <Badge tone="neutral" icon={false}>Archivé</Badge> : null}</span>
                          <span className="font-mono text-xs text-muted">{a.identifierLast4 ? `•••• ${a.identifierLast4}` : "Sans identifiant"}</span>
                        </span>
                        <span className="rounded-xs bg-canvas px-1.5 py-0.5 font-mono text-xs">{a.currency}</span>
                        {permissions.has("IMPORT_CREATE") && !a.archived ? <Link className="inline-flex min-h-11 items-center text-xs font-medium text-link hover:underline lg:min-h-0" href={`/app/${orgId}/imports/new?account=${a.id}`} aria-label={`Importer un relevé sur ${a.name}`}>Importer</Link> : null}
                        <Link className="inline-flex min-h-11 items-center text-xs font-medium text-link hover:underline lg:min-h-0" href={`/app/${orgId}/transactions?accountId=${a.id}`} aria-label={`Transactions de ${a.name}`}>Transactions</Link>
                        {canManage ? (a.archived ? (
                          s.archived ? null : <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "restore-account", item: a })} aria-label={`Restaurer ${a.name}`} title="Restaurer"><ArchiveRestore aria-hidden className="size-4" /></Button>
                        ) : (
                          <span className="flex">
                            <Button size="sm" variant="ghost" onClick={() => setEditingAccount(a)} aria-label={`Modifier ${a.name}`} title="Modifier"><Pencil aria-hidden className="size-4" /></Button>
                            <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "archive-account", item: a })} aria-label={`Archiver ${a.name}`} title="Archiver"><Archive aria-hidden className="size-4" /></Button>
                          </span>
                        )) : null}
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
      <RenameSourceDialog source={renaming} onClose={() => setRenaming(null)} orgId={orgId} onDone={refresh} />
      <EditAccountDialog account={editingAccount} onClose={() => setEditingAccount(null)} orgId={orgId} onDone={refresh} />
      <ConfirmDialog open={pending !== null} onClose={() => setPending(null)} onConfirm={() => run(pending!)}
        title={pending ? CONFIRM[pending.kind].title : ""} confirmLabel={pending ? CONFIRM[pending.kind].label : ""}
        tone={pending?.kind.startsWith("archive") ? "danger" : "primary"}>
        {pending ? <><p className="font-medium text-navy">{pending.item.name}</p><p>{CONFIRM[pending.kind].text}</p></> : null}
      </ConfirmDialog>
    </>
  );
}

const CONFIRM: Record<Pending["kind"], { title: string; label: string; text: string }> = {
  "archive-source": { title: "Archiver la source", label: "Archiver", text: "La source disparaît des listes de choix. Ses comptes doivent être archivés auparavant ; rien n'est supprimé et vous pourrez la restaurer." },
  "restore-source": { title: "Restaurer la source", label: "Restaurer", text: "La source redevient disponible. Ses comptes archivés restent archivés : restaurez ceux dont vous avez besoin." },
  "archive-account": { title: "Archiver le compte", label: "Archiver", text: "Ses transactions, rapprochements et rapports sont conservés à l'identique. Les nouveaux imports sur ce compte seront refusés jusqu'à sa restauration." },
  "restore-account": { title: "Restaurer le compte", label: "Restaurer", text: "Le compte accepte de nouveau les imports de relevés." },
};

function RenameSourceDialog({ source, onClose, orgId, onDone }: { source: Source | null; onClose: () => void; orgId: string; onDone: () => Promise<void> }) {
  const notify = useToast();
  const [name, setName] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  if (source && shown !== source.id) { setShown(source.id!); setName(source.name ?? ""); setErr(null); }
  async function submit(e: FormEvent) {
    e.preventDefault(); if (!source) return; setErr(null); setBusy(true);
    try {
      await unwrap(api.PATCH("/api/v1/organizations/{orgId}/sources/{id}", { params: { path: { orgId, id: source.id! }, header: { "If-Match": `"${source.version ?? 0}"` } }, body: { name: name.trim() } }));
      await onDone(); notify({ kind: "success", text: "Source renommée." }); setShown(null); onClose();
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <Dialog open={source !== null} onClose={() => { setShown(null); onClose(); }} title="Renommer la source" description={source ? `Type : ${SOURCE_TYPE[source.type ?? "OTHER"]} (non modifiable).` : undefined}
      footer={<><Button variant="ghost" onClick={() => { setShown(null); onClose(); }}>Annuler</Button><Button type="submit" form="rename-src-form" loading={busy} disabled={!name.trim()}>Enregistrer</Button></>}>
      <form id="rename-src-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError error={err} />
        <TextField label="Nom" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </form>
    </Dialog>
  );
}

function EditAccountDialog({ account, onClose, orgId, onDone }: { account: Account | null; onClose: () => void; orgId: string; onDone: () => Promise<void> }) {
  const notify = useToast();
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [clearId, setClearId] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  if (account && shown !== account.id) { setShown(account.id!); setName(account.name ?? ""); setIdentifier(""); setClearId(false); setErr(null); }
  function close() { setShown(null); onClose(); }
  async function submit(e: FormEvent) {
    e.preventDefault(); if (!account) return; setErr(null); setBusy(true);
    // Absent identifier keeps the current one; "" clears it.
    const id = clearId ? "" : identifier.trim() || undefined;
    try {
      await unwrap(api.PATCH("/api/v1/organizations/{orgId}/accounts/{id}", { params: { path: { orgId, id: account.id! }, header: { "If-Match": `"${account.version ?? 0}"` } }, body: { name: name.trim(), identifier: id } }));
      await onDone(); notify({ kind: "success", text: "Compte modifié." }); close();
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <Dialog open={account !== null} onClose={close} title="Modifier le compte" description={account ? `Devise : ${account.currency} (non modifiable).` : undefined}
      footer={<><Button variant="ghost" onClick={close}>Annuler</Button><Button type="submit" form="edit-acc-form" loading={busy} disabled={!name.trim()}>Enregistrer</Button></>}>
      <form id="edit-acc-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError error={err} />
        <TextField label="Nom du compte" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        <TextField label="Nouveau numéro de compte ou de téléphone" mono disabled={clearId} autoComplete="off" value={identifier} onChange={(e) => setIdentifier(e.target.value)}
          hint={account?.identifierLast4 ? `Actuel : •••• ${account.identifierLast4}. Laissez vide pour le conserver ; seuls les 4 derniers caractères sont gardés.` : "Facultatif. Seuls les 4 derniers caractères sont conservés."} />
        {account?.identifierLast4 ? (
          <label className="flex min-h-11 items-center gap-2 text-sm lg:min-h-0"><input type="checkbox" className="size-4 accent-forest" checked={clearId} onChange={(e) => setClearId(e.target.checked)} />Retirer l&apos;identifiant affiché</label>
        ) : null}
      </form>
    </Dialog>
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
      notify({ kind: "success", text: "Source déclarée. Ajoutez-lui maintenant un compte." }); setName(""); onClose();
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
      notify({ kind: "success", text: "Compte ajouté. Vous pouvez y importer un relevé." }); setName(""); setIdentifier(""); onClose();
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
