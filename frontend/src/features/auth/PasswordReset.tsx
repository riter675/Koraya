"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { FormError } from "@/components/ui/ErrorPanel";
import { PasswordField, TextField } from "@/components/ui/Field";
import { api, unwrap } from "@/lib/api/client";
import { isApiError } from "@/lib/errors/api-error";
import { AuthFrame } from "./AuthFrame";
import { PASSWORD_MAX, PASSWORD_MIN, takeTokenFromUrl } from "./authCalls";

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await unwrap(api.POST("/api/v1/auth/password/reset", { body: { email: email.trim() } }));
      setSent(true);
    } catch (err) { setError(err); } finally { setBusy(false); }
  }
  return (
    <AuthFrame eyebrow="Accès" title="Mot de passe oublié" intro="Nous envoyons un lien de réinitialisation valable 30 minutes."
      footer={<Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-link underline-offset-4 hover:underline lg:min-h-0">Revenir à la connexion</Link>}>
      {sent ? (
        <p role="status" className="text-sm text-ink">Si un compte existe pour <strong>{email}</strong>, un lien de réinitialisation vient d&apos;être envoyé. Pensez à regarder dans les courriers indésirables. <button type="button" className="k-hit font-semibold text-link underline underline-offset-4" onClick={() => setSent(false)}>Utiliser une autre adresse</button></p>
      ) : (
        <form method="post" onSubmit={submit} className="flex flex-col gap-4">
          <FormError error={error} />
          <TextField label="Adresse e-mail" type="email" inputMode="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" size="lg" loading={busy} className="w-full">Envoyer le lien</Button>
        </form>
      )}
    </AuthFrame>
  );
}

export function ResetPassword() {
  // Read the single-use token once, then remove it from the address bar (history, screenshots, Referer).
  const params = useSearchParams();
  const [token] = useState(() => params.get("token"));
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldErr, setFieldErr] = useState<{ pw?: string; confirm?: string }>({});
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { takeTokenFromUrl(); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const fe: typeof fieldErr = {};
    if (pw.length < PASSWORD_MIN) fe.pw = `${PASSWORD_MIN} caractères minimum`;
    if (pw.length > PASSWORD_MAX) fe.pw = `${PASSWORD_MAX} caractères maximum`;
    if (pw !== confirm) fe.confirm = "Les mots de passe ne correspondent pas";
    setFieldErr(fe);
    if (Object.keys(fe).length || !token) return;
    setBusy(true);
    setError(null);
    try {
      await unwrap(api.POST("/api/v1/auth/password/reset/confirm", { body: { token, newPassword: pw } }));
      setDone(true);
    } catch (err) {
      if (isApiError(err) && err.code === "WEAK_PASSWORD") setFieldErr({ pw: "Mot de passe trop faible ou trop courant." });
      else setError(err);
    } finally { setBusy(false); }
  }

  if (done) {
    return (
      <AuthFrame title="Mot de passe modifié">
        <p role="status" className="text-sm">Votre mot de passe a été changé et toutes vos sessions ont été fermées.</p>
        <ButtonLink href="/login" size="lg" className="mt-6 w-full">Se connecter</ButtonLink>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame eyebrow="Accès" title="Nouveau mot de passe">
      {token === null ? (
        <div className="flex flex-col gap-5"><p className="text-sm text-muted">Ce lien est incomplet : il a peut-être été coupé par votre messagerie.</p><ButtonLink href="/forgot-password" size="lg" className="w-full">Demander un nouveau lien</ButtonLink></div>
      ) : (
        <form method="post" onSubmit={submit} noValidate className="flex flex-col gap-4">
          <FormError error={error} />
          <PasswordField label="Nouveau mot de passe" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} error={fieldErr.pw} hint={`${PASSWORD_MIN} caractères minimum.`} />
          <PasswordField label="Confirmer" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} error={fieldErr.confirm} />
          <Button type="submit" size="lg" loading={busy} className="w-full" disabled={!token}>Enregistrer</Button>
        </form>
      )}
    </AuthFrame>
  );
}
