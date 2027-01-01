"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MailPlus, UserMinus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useOrganization } from "@/features/organizations/useOrganization";
import { useSession } from "@/features/session/useSession";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { errorMessage } from "@/lib/errors/messages";
import { isApiError } from "@/lib/errors/api-error";
import { formatDate, formatDateTime } from "@/lib/formatting/dates";
import { ROLE_HELP, ROLE_LABELS, ROLES_BY_RANK } from "@/lib/permissions";

type Role = (typeof ROLES_BY_RANK)[number];

export function MembersPage() {
  const { orgId, permissions, org } = useOrganization();
  const me = useSession().data?.user;
  const qc = useQueryClient();
  const notify = useToast();
  const canManage = permissions.has("MEMBER_MANAGE");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [changing, setChanging] = useState<{ userId: string; name: string; from: string; role: Role } | null>(null);
  const [revoking, setRevoking] = useState<{ userId: string; name: string } | null>(null);

  const members = useQuery({ queryKey: keys.scoped(orgId, "members"), queryFn: () => unwrap(api.GET("/api/v1/organizations/{id}/members", { params: { path: { id: orgId } } })) });
  const invitations = useQuery({
    queryKey: keys.scoped(orgId, "invitations"), enabled: canManage,
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{id}/invitations", { params: { path: { id: orgId } } })),
  });
  const invalidate = () => qc.invalidateQueries({ queryKey: keys.scoped(orgId) });
  const onError = (e: unknown) => notify({ kind: "error", text: errorMessage(e), traceId: isApiError(e) ? e.traceId : undefined });

  async function changeRole(v: { userId: string; role: Role }) {
    await unwrap(api.PUT("/api/v1/organizations/{id}/members/{userId}/role", { params: { path: { id: orgId, userId: v.userId } }, body: { role: v.role } }));
    notify({ kind: "success", text: "Rôle modifié." });
    await invalidate();
  }
  const revokeMember = useMutation({
    mutationFn: (userId: string) => unwrap(api.DELETE("/api/v1/organizations/{id}/members/{userId}", { params: { path: { id: orgId, userId } } })),
    onSuccess: () => { setRevoking(null); notify({ kind: "success", text: "Accès retiré." }); void invalidate(); },
    onError,
  });
  const revokeInvitation = useMutation({
    mutationFn: (invitationId: string) => unwrap(api.DELETE("/api/v1/organizations/{id}/invitations/{invitationId}", { params: { path: { id: orgId, invitationId } } })),
    onSuccess: () => { notify({ kind: "success", text: "Invitation annulée." }); void invalidate(); },
    onError,
  });

  const pending = (invitations.data ?? []).filter((i) => i.status === "PENDING");
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Gouvernance" title="Membres"
        description="Chaque membre a un rôle ; le rôle fixe ce qu'il peut voir et faire. Vous ne pouvez pas attribuer un rôle supérieur au vôtre."
        actions={canManage ? <Button onClick={() => setInviteOpen(true)}><MailPlus aria-hidden className="size-4" />Inviter</Button> : null} />
      {members.isPending ? <TableSkeleton /> : members.isError ? <ErrorPanel error={members.error} onRetry={() => void members.refetch()} /> : (
        <div className="relative overflow-x-auto k-panel">
          {/* On a phone each member is a block (same table, same reading order): a five-column table would hide the role. */}
          <table className="w-full text-sm max-md:block">
            <caption className="sr-only">Membres de {org?.legalName}</caption>
            <thead className="max-md:sr-only border-b border-line bg-ivory text-left text-xs text-muted">
              <tr><th scope="col" className="px-4 py-3 font-medium whitespace-nowrap">Membre</th><th scope="col" className="px-4 py-3 font-medium whitespace-nowrap">Rôle</th><th scope="col" className="px-4 py-3 font-medium whitespace-nowrap">Double authentification</th><th scope="col" className="px-4 py-3 font-medium whitespace-nowrap">Depuis</th>{canManage ? <th scope="col" className="px-4 py-2.5"><span className="sr-only">Actions</span></th> : null}</tr>
            </thead>
            <tbody className="divide-y divide-line max-md:block">
              {members.data.map((m) => {
                const self = m.userId === me?.id;
                const name = `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim() || m.email || "Membre sans nom";
                return (
                  <tr key={m.membershipId} className="max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-4 max-md:gap-y-2 max-md:px-4 max-md:py-4">
                    <td className="max-md:w-full md:px-4 md:py-3"><p className="font-medium">{name}{self ? <span className="text-muted"> (vous)</span> : null}</p><p className="text-xs break-all text-muted">{m.email}</p></td>
                    <td className="max-md:w-full md:px-4 md:py-3">
                      {canManage && !self ? (
                        <label className="sr-only" htmlFor={`role-${m.userId}`}>Rôle de {name}</label>
                      ) : null}
                      {canManage && !self ? (
                        <select id={`role-${m.userId}`} value={m.role}
                          onChange={(e) => setChanging({ userId: m.userId!, name, from: m.role ?? "", role: e.target.value as Role })}
                          className="k-select max-md:w-full h-11 rounded-md border border-field bg-surface pl-3 text-base lg:text-sm">
                          {ROLES_BY_RANK.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                        </select>
                      ) : <span>{ROLE_LABELS[m.role ?? ""] ?? m.role}</span>}
                    </td>
                    <td className="md:px-4 md:py-3"><span className="mr-1.5 text-xs text-muted md:hidden">Double authentification</span>{m.mfaEnabled ? <Badge tone="success">Activée</Badge> : <Badge tone="neutral">Non activée</Badge>}</td>
                    <td className="text-muted tabular max-md:text-xs md:px-4 md:py-3"><span className="md:hidden">Depuis le </span>{formatDate(m.joinedAt)}</td>
                    {canManage ? (
                      <td className="text-right max-md:-ml-3 max-md:empty:hidden md:px-4 md:py-3">
                        {!self ? <Button variant="ghost" size="sm" onClick={() => setRevoking({ userId: m.userId!, name })}><UserMinus aria-hidden className="size-4" />Retirer</Button> : null}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {canManage ? (
        <section className="mt-10">
          <ArchitecturalSectionHeader as="h2" title="Invitations en attente" description="Une invitation expire au bout de 7 jours." />
          {invitations.isPending ? <TableSkeleton rows={2} cols={3} /> : invitations.isError ? <ErrorPanel error={invitations.error} onRetry={() => void invitations.refetch()} /> : pending.length === 0 ? (
            <ModularEmptyState title="Aucune invitation en attente" description="Invitez un membre de votre équipe avec son adresse e-mail professionnelle." action={<Button variant="secondary" onClick={() => setInviteOpen(true)}>Inviter un membre</Button>} />
          ) : (
            <ul className="divide-y divide-line k-panel">
              {pending.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                  <span className="min-w-0 flex-1"><span className="font-medium">{i.email}</span> <Badge tone="pending">{ROLE_LABELS[i.role ?? ""] ?? i.role}</Badge></span>
                  <span className="text-xs text-muted">expire le {formatDateTime(i.expiresAt)}</span>
                  <Button variant="ghost" size="sm" loading={revokeInvitation.isPending && revokeInvitation.variables === i.id} onClick={() => revokeInvitation.mutate(i.id!)}>Annuler</Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <InviteDialog open={inviteOpen} onClose={() => setInviteOpen(false)} orgId={orgId} myRole={org?.myRole} onDone={() => { setInviteOpen(false); notify({ kind: "success", text: "Invitation envoyée." }); void invalidate(); }} />
      <ConfirmDialog open={changing !== null} onClose={() => setChanging(null)} onConfirm={() => changeRole(changing!)} title="Changer le rôle" confirmLabel="Changer le rôle">
        {changing ? <>
          <p className="font-medium text-navy">{changing.name} : {ROLE_LABELS[changing.from] ?? changing.from} → {ROLE_LABELS[changing.role]}</p>
          <p>{ROLE_HELP[changing.role]}</p>
          <p className="text-muted">Le changement s&apos;applique tout de suite et figure dans le journal d&apos;audit.</p>
        </> : null}
      </ConfirmDialog>
      <Dialog open={revoking !== null} onClose={() => setRevoking(null)} title="Retirer l'accès"
        description={revoking ? `${revoking.name} perdra immédiatement l'accès à l'organisation. Ses actions passées restent dans le journal d'audit.` : undefined}
        footer={<><Button variant="ghost" onClick={() => setRevoking(null)}>Annuler</Button><Button variant="danger" loading={revokeMember.isPending} onClick={() => revoking && revokeMember.mutate(revoking.userId)}>Retirer l&apos;accès</Button></>}>
        <p className="text-sm">Cette action est enregistrée dans le journal d&apos;audit.</p>
      </Dialog>
    </>
  );
}

function InviteDialog({ open, onClose, orgId, myRole, onDone }: { open: boolean; onClose: () => void; orgId: string; myRole?: string | null; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("VIEWER");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const myRank = ROLES_BY_RANK.indexOf((myRole ?? "VIEWER") as Role);
  const allowed = ROLES_BY_RANK.filter((_, i) => i >= myRank || myRole === "OWNER");
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      await unwrap(api.POST("/api/v1/organizations/{id}/members", { params: { path: { id: orgId } }, body: { email: email.trim(), role } }));
      setEmail(""); onDone();
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Inviter un membre" description="La personne reçoit un lien valable 7 jours, à ouvrir avec cette adresse."
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button type="submit" form="invite" loading={busy}>Envoyer l&apos;invitation</Button></>}>
      <form id="invite" onSubmit={submit} className="flex flex-col gap-4">
        <FormError error={err} />
        <TextField label="Adresse e-mail" type="email" inputMode="email" autoComplete="off" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <SelectField label="Rôle" required value={role} onChange={(e) => setRole(e.target.value as Role)} hint={ROLE_HELP[role]}>
          {allowed.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </SelectField>
      </form>
    </Dialog>
  );
}
