"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/ErrorPanel";
import { PasswordField, TextField } from "@/components/ui/Field";
import { api, unwrap } from "@/lib/api/client";
import { isApiError } from "@/lib/errors/api-error";
import { AuthFrame } from "./AuthFrame";
import { PASSWORD_MAX, PASSWORD_MIN } from "./authCalls";
import { ResendVerification } from "./ResendVerification";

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
      <AuthFrame eyebrow="Inscription" title="Vérifiez votre boîte de réception">
        <div className="flex flex-col gap-5 text-sm leading-relaxed text-ink">
          <span aria-hidden className="flex size-12 items-center justify-center rounded-full bg-forest-soft text-link"><MailCheck className="size-6" /></span>
          {/* Same message whether or not the address already had an account (the backend does not reveal it). */}
          <p>Si l&apos;adresse <strong>{done}</strong> peut être utilisée, un e-mail de confirmation vient d&apos;y être envoyé. Le lien est valable 24 heures.</p>
          <p className="text-muted">Rien reçu après quelques minutes ? Regardez dans les courriers indésirables, ou demandez un nouveau lien.</p>
          <ResendVerification email={done} />
          <Link href="/login" className="w-fit font-semibold text-link underline-offset-4 hover:underline">Aller à la connexion</Link>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame wide eyebrow="Inscription" title="Créer un compte" intro="KORAYA est en version d’essai. Vous pourrez ensuite ouvrir votre espace Personnel, créer votre organisation ou rejoindre celle qui vous a invité."
      footer={<p>Déjà inscrit ? <Link href="/login" className="font-semibold text-link underline-offset-4 hover:underline">Se connecter</Link></p>}>
      <form method="post" onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
        <p className="-mt-2 text-xs text-muted">Les champs marqués <span aria-hidden className="text-danger">*</span><span className="sr-only">d&apos;un astérisque</span> sont obligatoires.</p>
        <FormError error={error} />
        <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
          <TextField label="Prénom" autoComplete="given-name" required error={errors.firstName?.message} {...register("firstName")} />
          <TextField label="Nom" autoComplete="family-name" required error={errors.lastName?.message} {...register("lastName")} />
        </div>
        <TextField label="Adresse e-mail" type="email" inputMode="email" autoComplete="email" placeholder="nom@exemple.com" required error={errors.email?.message} {...register("email")} />
        <TextField label="Téléphone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+228 90 00 00 00" hint="Facultatif. Format international, ex. +228 90 00 00 00" error={errors.phone?.message} {...register("phone")} />
        <PasswordField label="Mot de passe" autoComplete="new-password" required hint={`${PASSWORD_MIN} caractères minimum. Une phrase de passe est idéale.`} error={errors.password?.message} {...register("password")} />
        <PasswordField label="Confirmer le mot de passe" autoComplete="new-password" required error={errors.confirm?.message} {...register("confirm")} />
        <Button type="submit" size="lg" loading={isSubmitting} className="mt-1 w-full">{isSubmitting ? "Création du compte…" : "Créer le compte"}</Button>
        <p className="text-sm leading-relaxed text-muted">
          À lire avant de commencer : <Link href="/confidentialite" className="font-semibold text-link underline underline-offset-4">Confidentialité</Link> et <Link href="/conditions" className="font-semibold text-link underline underline-offset-4">Conditions générales</Link>, encore à l’état de projet.
        </p>
      </form>
    </AuthFrame>
  );
}
