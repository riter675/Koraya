"use client";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/ErrorPanel";
import { TextField } from "@/components/ui/Field";
import { isApiError } from "@/lib/errors/api-error";
import { AuthFrame } from "./AuthFrame";
import { postAuth, safeNext } from "./authCalls";

export function MfaForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [useRecovery, setUseRecovery] = useState(false);
  const [value, setValue] = useState("");
  const [fieldError, setFieldError] = useState<string>();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const next = safeNext(params.get("next"));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const v = value.replace(/\s/g, "");
    if (!useRecovery && !/^\d{6}$/.test(v)) return setFieldError("Le code comporte 6 chiffres.");
    if (useRecovery && v.length < 8) return setFieldError("Saisissez un code de récupération complet.");
    setFieldError(undefined);
    setBusy(true);
    try {
      await postAuth("/bff/auth/mfa", useRecovery ? { recoveryCode: v } : { code: v });
      qc.clear();
      router.replace(next);
    } catch (err) {
      setError(err);
      if (isApiError(err) && err.code === "MFA_CHALLENGE_EXPIRED") setTimeout(() => router.replace("/login"), 2500);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame eyebrow="Sécurité" title="Vérification en deux étapes"
      intro={useRecovery ? "Saisissez l'un de vos codes de récupération. Chaque code ne sert qu'une fois." : "Saisissez le code à 6 chiffres affiché par votre application d'authentification."}
      footer={<Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-link underline-offset-4 hover:underline lg:min-h-0">Revenir à la connexion</Link>}>
      <form method="post" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError error={error} />
        {useRecovery ? (
          <TextField key="rec" label="Code de récupération" autoComplete="off" mono required value={value} error={fieldError}
            onChange={(e) => setValue(e.target.value)} autoFocus />
        ) : (
          <TextField key="totp" label="Code de vérification" inputMode="numeric" autoComplete="one-time-code" mono required maxLength={7}
            value={value} error={fieldError} onChange={(e) => setValue(e.target.value)} autoFocus />
        )}
        <Button type="submit" size="lg" loading={busy} className="w-full">Vérifier</Button>
        <button type="button" className="min-h-11 text-sm font-medium text-link underline-offset-4 hover:underline" onClick={() => { setUseRecovery((r) => !r); setValue(""); setFieldError(undefined); setError(null); }}>
          {useRecovery ? "Utiliser un code de l'application" : "Utiliser un code de récupération"}
        </button>
      </form>
    </AuthFrame>
  );
}
