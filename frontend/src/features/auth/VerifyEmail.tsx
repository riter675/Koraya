"use client";
import { CheckCircle2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { FormError } from "@/components/ui/ErrorPanel";
import { TextField } from "@/components/ui/Field";
import { api, unwrap } from "@/lib/api/client";
import { AuthFrame } from "./AuthFrame";
import { takeTokenFromUrl } from "./authCalls";

export function VerifyEmail() {
  const params = useSearchParams();
  const [token] = useState(() => params.get("token"));
  const [state, setState] = useState<"checking" | "ok" | "failed" | "missing">(token ? "checking" : "missing");
  const [error, setError] = useState<unknown>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !token) return; // React strict mode runs effects twice; the token is single-use
    started.current = true;
    takeTokenFromUrl();
    unwrap(api.POST("/api/v1/auth/email/verify", { body: { token } }))
      .then(() => setState("ok"))
      .catch((e) => { setError(e); setState("failed"); });
  }, [token]);

  if (state === "ok") {
    return (
      <AuthFrame title="Adresse confirmée">
        <div className="flex flex-col gap-4 text-sm">
          <CheckCircle2 aria-hidden className="size-8 text-success" />
          <p role="status">Votre adresse e-mail est confirmée. Vous pouvez vous connecter.</p>
          <ButtonLink href="/login" size="lg" className="w-full">Se connecter</ButtonLink>
        </div>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame title={state === "checking" ? "Confirmation en cours…" : "Confirmer votre adresse"}>
      {state === "checking" ? <p role="status" className="text-sm text-muted">Vérification du lien…</p> : (
        <div className="flex flex-col gap-6">
          {state === "failed" ? <FormError error={error} /> : <p className="text-sm text-muted">Ce lien de confirmation est incomplet.</p>}
          <ResendForm />
        </div>
      )}
    </AuthFrame>
  );
}

function ResendForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await unwrap(api.POST("/api/v1/auth/email/verify/resend", { body: { email: email.trim() } }));
      setSent(true);
    } catch (err) { setError(err); } finally { setBusy(false); }
  }
  if (sent) return <p role="status" className="text-sm text-ink">Si un compte non confirmé existe pour cette adresse, un nouveau lien vient d&apos;être envoyé.</p>;
  return (
    <form method="post" onSubmit={submit} className="flex flex-col gap-3">
      <p className="text-sm font-medium text-navy">Recevoir un nouveau lien</p>
      <FormError error={error} />
      <TextField label="Adresse e-mail" type="email" inputMode="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <Button type="submit" variant="secondary" loading={busy}>Renvoyer le lien</Button>
    </form>
  );
}
