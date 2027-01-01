"use client";
import { useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";

/** Unexpected render error. Shows Next’s digest (server log correlation), never the error message or stack. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { /* reported server-side; nothing sensitive is logged in the browser */ }, [error]);
  return (
    <main id="main" className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-3xl text-navy">Une erreur inattendue s’est produite</h1>
      <p className="max-w-md text-sm text-muted">Vos données ne sont pas affectées. Réessayez ; si le problème persiste, {error.digest ? "communiquez la référence ci-dessous à l’assistance." : "revenez à l’accueil."}</p>
      {error.digest ? <code className="font-mono text-xs text-ink">{error.digest}</code> : null}
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={reset}>Réessayer</Button>
        <ButtonLink href="/app" variant="secondary">Retour à l’accueil</ButtonLink>
      </div>
    </main>
  );
}
