"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/ErrorPanel";
import { TextField } from "@/components/ui/Field";
import { api, unwrap } from "@/lib/api/client";
import { isApiError } from "@/lib/errors/api-error";
import { AuthFrame } from "./AuthFrame";
import { PASSWORD_MAX, PASSWORD_MIN } from "./authCalls";

const schema = z.object({
  firstName: z.string().trim().min(1, "Prénom requis").max(100),
  lastName: z.string().trim().min(1, "Nom requis").max(100),
  email: z.string().trim().min(1, "Adresse e-mail requise").email("Adresse e-mail invalide").max(254),
  phone: z.string().trim().max(32).optional(),
  password: z.string().min(PASSWORD_MIN, `${PASSWORD_MIN} caractères minimum`).max(PASSWORD_MAX),
  confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Les mots de passe ne correspondent pas" });
type Values = z.infer<typeof schema>;

export function RegisterForm() {
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const { register, handleSubmit, setError: setFieldError, formState: { errors, isSubmitting } } = useForm<Values>({ resolver: zodResolver(schema) });

  async function onSubmit(v: Values) {
    setError(null);
    try {
      await unwrap(api.POST("/api/v1/auth/register", { body: { email: v.email, password: v.password, firstName: v.firstName, lastName: v.lastName, phone: v.phone || null } }));
      setDone(v.email);
    } catch (e) {
      if (isApiError(e) && e.code === "WEAK_PASSWORD") setFieldError("password", { message: "Mot de passe trop faible ou trop courant, ou contenant votre adresse e-mail." });
      else if (isApiError(e) && Object.keys(e.fieldErrors).length) {
        for (const [k, m] of Object.entries(e.fieldErrors)) if (k in schema.shape) setFieldError(k as keyof Values, { message: m });
      } else setError(e);
    }
  }

  if (done) {
    return (
      <AuthFrame title="Vérifiez votre boîte de réception">
        <div className="flex flex-col gap-4 text-sm text-graphite">
          <MailCheck aria-hidden className="size-8 text-electric-ink" />
          {/* Same message whether or not the address already had an account (the backend does not reveal it). */}
          <p>Si l&apos;adresse <strong>{done}</strong> peut être utilisée, un e-mail de confirmation vient d&apos;y être envoyé. Le lien est valable 24 heures.</p>
          <Link href="/login" className="font-medium text-electric-ink hover:underline">Aller à la connexion</Link>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Créer un compte" intro="Vous pourrez ensuite créer votre organisation ou rejoindre celle qui vous a invité."
      footer={<p>Déjà inscrit ? <Link href="/login" className="font-medium text-electric-ink hover:underline">Se connecter</Link></p>}>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        <FormError error={error} />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Prénom" autoComplete="given-name" required error={errors.firstName?.message} {...register("firstName")} />
          <TextField label="Nom" autoComplete="family-name" required error={errors.lastName?.message} {...register("lastName")} />
        </div>
        <TextField label="Adresse e-mail professionnelle" type="email" autoComplete="email" required error={errors.email?.message} {...register("email")} />
        <TextField label="Téléphone" type="tel" autoComplete="tel" hint="Facultatif. Format international, ex. +228 90 00 00 00" error={errors.phone?.message} {...register("phone")} />
        <TextField label="Mot de passe" type="password" autoComplete="new-password" required hint={`${PASSWORD_MIN} caractères minimum. Une phrase de passe est idéale.`} error={errors.password?.message} {...register("password")} />
        <TextField label="Confirmer le mot de passe" type="password" autoComplete="new-password" required error={errors.confirm?.message} {...register("confirm")} />
        <Button type="submit" loading={isSubmitting} className="w-full">Créer le compte</Button>
      </form>
    </AuthFrame>
  );
}
