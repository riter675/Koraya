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
import { TextField } from "@/components/ui/Field";
import { AuthFrame } from "./AuthFrame";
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
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Values>({ resolver: zodResolver(schema) });
  const next = safeNext(params.get("next"));
  const expired = params.get("reason") === "expired";

  async function onSubmit(v: Values) {
    setError(null);
    try {
      const r = await postAuth<{ status: string }>("/bff/auth/login", v);
      qc.clear();
      if (r.status === "MFA_REQUIRED") router.push(`/login/mfa?next=${encodeURIComponent(next)}`);
      else router.replace(next);
    } catch (e) {
      setError(e);
    }
  }

  return (
    <AuthFrame
      title="Connexion"
      intro={expired ? <p role="status" className="rounded-sm bg-warning-soft px-3 py-2 text-warning">Votre session a expiré. Reconnectez-vous pour continuer.</p> : "Accédez à l'espace financier de votre organisation."}
      footer={<p>Pas encore de compte ? <Link href="/register" className="font-medium text-electric-ink hover:underline">Créer un compte</Link></p>}
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        <FormError error={error} />
        <TextField label="Adresse e-mail" type="email" autoComplete="username" required error={errors.email?.message} {...register("email")} />
        <TextField label="Mot de passe" type="password" autoComplete="current-password" required error={errors.password?.message} {...register("password")} />
        <div className="flex justify-end">
          <Link href="/forgot-password" className="text-sm text-electric-ink hover:underline">Mot de passe oublié ?</Link>
        </div>
        <Button type="submit" loading={isSubmitting} className="w-full">Se connecter</Button>
      </form>
    </AuthFrame>
  );
}
