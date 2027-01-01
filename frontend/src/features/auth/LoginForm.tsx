"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/ErrorPanel";
import { PasswordField, TextField } from "@/components/ui/Field";
import { isApiError } from "@/lib/errors/api-error";
import { AuthFrame } from "./AuthFrame";
import { ResendVerification } from "./ResendVerification";
import { postAuth, safeNext } from "./authCalls";

const schema = z.object({
  email: z.string().trim().min(1, "Saisissez votre adresse e-mail").email("Adresse e-mail invalide").max(254),
  password: z.string().min(1, "Saisissez votre mot de passe").max(128),
});
type Values = z.infer<typeof schema>;

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const [unverified, setUnverified] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Values>({ resolver: zodResolver(schema) });
  const next = safeNext(params.get("next"));
  const expired = params.get("reason") === "expired";

  async function onSubmit(v: Values) {
    setError(null);
    setUnverified(null);
    try {
      const r = await postAuth<{ status: string }>("/bff/auth/login", v);
      qc.clear();
      if (r.status === "MFA_REQUIRED") router.push(`/login/mfa?next=${encodeURIComponent(next)}`);
      else router.replace(next);
    } catch (e) {
      if (isApiError(e) && e.code === "EMAIL_NOT_VERIFIED") setUnverified(v.email);
      else setError(e);
    }
  }

  return (
    <AuthFrame
      eyebrow="Espace client"
      title="Connexion"
      intro={expired ? <p role="status" className="rounded-sm bg-warning-soft px-3 py-2 text-warning">Votre session a expiré. Reconnectez-vous pour continuer.</p> : "Retrouvez votre espace Personnel ou celui de votre organisation."}
      footer={<p>Pas encore de compte ? <Link href="/register" className="font-semibold text-link underline-offset-4 hover:underline">Créer un compte</Link></p>}
    >
      <form method="post" onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
        <FormError error={error} />
        {unverified ? (
          <div className="flex flex-col gap-3 rounded-md border border-line bg-surface p-4">
            <p role="alert" className="text-sm text-ink">L&apos;adresse <strong className="break-words">{unverified}</strong> n&apos;est pas encore confirmée. Ouvrez le lien reçu par e-mail, ou demandez-en un nouveau s&apos;il a expiré.</p>
            <ResendVerification key={unverified} email={unverified} />
          </div>
        ) : null}
        <TextField label="Adresse e-mail" type="email" inputMode="email" autoComplete="username" placeholder="nom@exemple.com" required error={errors.email?.message} {...register("email")} />
        <PasswordField label="Mot de passe" autoComplete="current-password" required error={errors.password?.message} {...register("password")} />
        <div className="-mt-4 flex justify-end lg:-mt-2">
          <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-sm font-medium text-link underline-offset-4 hover:underline lg:min-h-0">Mot de passe oublié ?</Link>
        </div>
        <Button type="submit" size="lg" loading={isSubmitting} className="w-full">Se connecter</Button>
      </form>
    </AuthFrame>
  );
}
