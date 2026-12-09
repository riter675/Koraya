"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { isApiError } from "@/lib/errors/api-error";
import { COUNTRIES, CURRENCIES } from "@/lib/reference-data";

const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
export const organizationSchema = z.object({
  legalName: z.string().trim().min(1, "Raison sociale requise").max(200),
  tradeName: opt(200),
  rccm: opt(60),
  taxId: opt(60),
  country: z.string().length(2, "Pays requis"),
  address: opt(500),
  sector: opt(100),
  phone: opt(20),
  email: z.string().trim().max(254).optional().transform((v) => (v ? v : null)).refine((v) => !v || z.email().safeParse(v).success, "Adresse e-mail invalide"),
  legalRepresentative: opt(200),
  defaultCurrency: z.string().length(3),
});
type In = z.input<typeof organizationSchema>;
type Out = z.output<typeof organizationSchema>;

export function CreateOrganizationForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const { register, handleSubmit, setError: setFieldError, formState: { errors, isSubmitting } } = useForm<In, unknown, Out>({
    resolver: zodResolver(organizationSchema),
    defaultValues: { country: "TG", defaultCurrency: "XOF" },
  });

  async function onSubmit(v: Out) {
    setError(null);
    try {
      const org = await unwrap(api.POST("/api/v1/organizations", { body: { ...v, timezone: "Africa/Lome", locale: "fr-TG" } }));
      await qc.invalidateQueries({ queryKey: keys.orgs() });
      router.replace(`/app/${org.id}`);
    } catch (e) {
      if (isApiError(e) && Object.keys(e.fieldErrors).length) {
        for (const [k, m] of Object.entries(e.fieldErrors)) setFieldError(k as keyof In, { message: m });
      }
      setError(e);
    }
  }

  return (
    <>
      <ArchitecturalSectionHeader index="01" eyebrow="Organisation" title="Créer votre organisation"
        description="Vous en serez le propriétaire. Les informations légales servent à identifier l'entreprise ; elles ne sont pas vérifiées automatiquement." />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid max-w-3xl gap-5 md:grid-cols-2">
        <div className="md:col-span-2"><FormError error={error} /></div>
        <TextField className="md:col-span-2" label="Raison sociale" required error={errors.legalName?.message} {...register("legalName")} />
        <TextField label="Nom commercial" error={errors.tradeName?.message} {...register("tradeName")} />
        <TextField label="Secteur d'activité" error={errors.sector?.message} {...register("sector")} />
        <TextField label="RCCM" mono error={errors.rccm?.message} {...register("rccm")} />
        <TextField label="Numéro d'identification fiscale" mono error={errors.taxId?.message} {...register("taxId")} />
        <SelectField label="Pays" required error={errors.country?.message} {...register("country")}>
          {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
        </SelectField>
        <SelectField label="Devise de référence" required hint="Devise par défaut des rapports. Chaque compte garde sa propre devise." error={errors.defaultCurrency?.message} {...register("defaultCurrency")}>
          {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
        </SelectField>
        <TextField className="md:col-span-2" label="Adresse" error={errors.address?.message} {...register("address")} />
        <TextField label="Téléphone" type="tel" error={errors.phone?.message} {...register("phone")} />
        <TextField label="E-mail de l'entreprise" type="email" error={errors.email?.message} {...register("email")} />
        <TextField className="md:col-span-2" label="Représentant légal" error={errors.legalRepresentative?.message} {...register("legalRepresentative")} />
        <div className="md:col-span-2"><Button type="submit" loading={isSubmitting}>Créer l&apos;organisation</Button></div>
      </form>
    </>
  );
}
