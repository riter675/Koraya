"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { AuditEventTimeline } from "@/components/finance/AuditEventTimeline";
import { useMemberNames } from "@/features/audit/useMemberNames";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { Pagination } from "@/components/ui/Pagination";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { organizationSchema } from "@/features/organizations/CreateOrganizationForm";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { isApiError } from "@/lib/errors/api-error";
import { plural } from "@/lib/formatting/plural";
import { COUNTRIES, CURRENCIES } from "@/lib/reference-data";
import { VERIFICATION_STATUS, statusOf } from "@/lib/formatting/status";
import type { z } from "zod";

type In = z.input<typeof organizationSchema>;
type Out = z.output<typeof organizationSchema>;

export function SettingsPage() {
  const { org, orgId, permissions, isPending } = useOrganization();
  const qc = useQueryClient();
  const notify = useToast();
  const canEdit = permissions.has("ORG_UPDATE");
  const [err, setErr] = useState<unknown>(null);
  const form = useForm<In, unknown, Out>({ resolver: zodResolver(organizationSchema) });
  const { register, handleSubmit, reset, formState: { errors, isSubmitting, isDirty } } = form;

  useEffect(() => {
    if (!org) return;
    reset({
      legalName: org.legalName ?? "", tradeName: org.tradeName ?? "", rccm: org.rccm ?? "", taxId: org.taxId ?? "",
      country: org.country ?? "TG", address: org.address ?? "", sector: org.sector ?? "", phone: org.phone ?? "",
      email: org.email ?? "", legalRepresentative: org.legalRepresentative ?? "", defaultCurrency: org.defaultCurrency ?? "XOF",
    });
  }, [org, reset]);

  async function onSubmit(v: Out) {
    setErr(null);
    try {
      await unwrap(api.PATCH("/api/v1/organizations/{id}", { params: { path: { id: orgId }, header: { "If-Match": String(org?.version ?? "") } }, body: v }));
      notify({ kind: "success", text: "Organisation mise à jour." });
      await qc.invalidateQueries({ queryKey: keys.scoped(orgId) });
      await qc.invalidateQueries({ queryKey: keys.orgs() });
    } catch (e) { setErr(e); }
  }

  if (isPending || !org) return <TableSkeleton />;
  const verification = statusOf(VERIFICATION_STATUS, org.verificationStatus);
  const stale = isApiError(err) && err.code === "CONCURRENT_MODIFICATION";
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Gouvernance" title="Organisation"
        description="Informations légales déclarées par l'organisation. Elles ne sont pas vérifiées automatiquement."
        actions={<Badge tone={verification.tone}>{verification.label}</Badge>} />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid max-w-3xl gap-5 md:grid-cols-2">
        <fieldset disabled={!canEdit} className="contents">
          <div className={err ? "md:col-span-2" : "hidden"}>
            <FormError error={err} />
            {stale ? <Button className="mt-2" variant="secondary" size="sm" onClick={() => { setErr(null); void qc.invalidateQueries({ queryKey: keys.org(orgId) }); }}>Recharger la version actuelle</Button> : null}
          </div>
          <TextField className="md:col-span-2" label="Raison sociale" required error={errors.legalName?.message} {...register("legalName")} />
          <TextField label="Nom commercial" error={errors.tradeName?.message} {...register("tradeName")} />
          <TextField label="Secteur d'activité" error={errors.sector?.message} {...register("sector")} />
          <TextField label="RCCM" mono error={errors.rccm?.message} {...register("rccm")} />
          <TextField label="Numéro d'identification fiscale" mono error={errors.taxId?.message} {...register("taxId")} />
          <SelectField label="Pays" required {...register("country")}>{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}</SelectField>
          <SelectField label="Devise de référence" required {...register("defaultCurrency")}>{CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}</SelectField>
          <TextField className="md:col-span-2" label="Adresse" error={errors.address?.message} {...register("address")} />
          <TextField label="Téléphone" type="tel" error={errors.phone?.message} {...register("phone")} />
          <TextField label="E-mail" type="email" error={errors.email?.message} {...register("email")} />
          <TextField className="md:col-span-2" label="Représentant légal" error={errors.legalRepresentative?.message} {...register("legalRepresentative")} />
          {canEdit ? <div className="md:col-span-2"><Button type="submit" loading={isSubmitting} disabled={!isDirty}>Enregistrer</Button></div> : (
            <p className="text-sm text-muted md:col-span-2">Votre rôle permet la consultation uniquement.</p>
          )}
        </fieldset>
      </form>
      <section className="mt-12"><SecurityPolicy orgId={orgId} canEdit={canEdit} /></section>
      <section className="mt-12"><History orgId={orgId} /></section>
    </>
  );
}

function SecurityPolicy({ orgId, canEdit }: { orgId: string; canEdit: boolean }) {
  const qc = useQueryClient();
  const notify = useToast();
  const [asking, setAsking] = useState(false);
  const q = useQuery({
    queryKey: keys.scoped(orgId, "security-policy"),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{id}/security", { params: { path: { id: orgId } } })),
  });
  async function toggle(requireMfa: boolean) {
    await unwrap(api.PUT("/api/v1/organizations/{id}/security", { params: { path: { id: orgId } }, body: { requireMfa } }));
    notify({ kind: "success", text: requireMfa ? "La double authentification est désormais exigée." : "La double authentification n'est plus exigée." });
    await qc.invalidateQueries({ queryKey: keys.scoped(orgId) });
  }
  const p = q.data;
  return (
    <>
      <ArchitecturalSectionHeader as="h2" title="Sécurité" description="Règles d'accès qui s'appliquent à tous les membres de l'organisation." />
      {q.isPending ? <TableSkeleton rows={1} cols={2} /> : q.isError ? <ErrorPanel error={q.error} onRetry={() => void q.refetch()} /> : (
        <div className="flex flex-col gap-4 k-panel p-5 md:flex-row md:items-start md:justify-between">
          <div className="max-w-2xl">
            <h3 className="flex items-center gap-2 font-semibold text-navy">
              Double authentification obligatoire
              {p?.requireMfa ? <Badge tone="success">Exigée</Badge> : <Badge tone="neutral">Facultative</Badge>}
            </h3>
            <p className="mt-1 text-sm text-muted">
              Chaque membre doit saisir un code à usage unique à la connexion. Un membre qui ne l&apos;a pas activée voit un écran lui demandant de le faire avant d&apos;accéder aux données.
            </p>
            {p && (p.membersWithoutMfa ?? 0) > 0 ? (
              <p className="mt-2 text-sm text-warning">{p.membersWithoutMfa === 1
                ? `1 membre n'a pas encore activé la double authentification${p.requireMfa ? " : il n'a plus accès aux données." : "."}`
                : `${p.membersWithoutMfa} membres n'ont pas encore activé la double authentification${p.requireMfa ? " : ils n'ont plus accès aux données." : "."}`}</p>
            ) : p ? <p className="mt-2 text-sm text-success">Tous les membres ont activé la double authentification.</p> : null}
          </div>
          {canEdit && p ? (
            <Button variant={p.requireMfa ? "secondary" : "primary"} onClick={() => setAsking(true)}>
              {p.requireMfa ? "Ne plus exiger" : "Exiger pour tous"}
            </Button>
          ) : null}
          {p ? (
            <ConfirmDialog open={asking} onClose={() => setAsking(false)} onConfirm={() => toggle(!p.requireMfa)} tone={p.requireMfa ? "danger" : "primary"}
              title={p.requireMfa ? "Ne plus exiger la double authentification ?" : "Exiger la double authentification ?"} confirmLabel={p.requireMfa ? "Ne plus exiger" : "Exiger pour tous"}>
              {p.requireMfa ? <p>Un mot de passe volé suffira alors pour entrer chez les membres qui n&apos;ont pas de second facteur. Ceux qui l&apos;ont activé le gardent.</p>
                : (p.membersWithoutMfa ?? 0) > 0 ? <p><strong>{plural(p.membersWithoutMfa ?? 0, "membre ne l'a", "membres ne l'ont")} pas encore activée</strong> et perdra l&apos;accès aux données jusqu&apos;à l&apos;avoir fait. Si vous êtes concerné, activez-la d&apos;abord dans « Mon compte ».</p>
                : <p>Tous les membres l&apos;ont déjà activée : personne ne perdra l&apos;accès.</p>}
            </ConfirmDialog>
          ) : null}
        </div>
      )}
    </>
  );
}

function History({ orgId }: { orgId: string }) {
  const [page, setPage] = useState(0);
  const { names } = useMemberNames(orgId);
  const q = useQuery({
    queryKey: keys.scoped(orgId, "history", page),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{id}/history", { params: { path: { id: orgId }, query: { page, size: 20 } } })),
    placeholderData: (p) => p,
  });
  return (
    <>
      <ArchitecturalSectionHeader as="h2" title="Historique des modifications" description="Événements d'audit concernant l'organisation elle-même." />
      {q.isPending ? <TableSkeleton rows={4} cols={2} /> : q.isError ? <ErrorPanel error={q.error} onRetry={() => void q.refetch()} /> : (
        <div className="k-panel px-4">
          <AuditEventTimeline events={q.data.items ?? []} actorName={(id) => names.get(id)} />
          <Pagination page={q.data.page ?? 0} totalPages={q.data.totalPages ?? 0} totalItems={q.data.totalItems ?? 0} size={q.data.size ?? 20} onPage={setPage} />
        </div>
      )}
    </>
  );
}
