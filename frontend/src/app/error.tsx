"use client";
import { useEffect } from "react";
import { Button } from "@/components/ui/Button";

/** Unexpected render error. Shows Next’s digest (server log correlation), never the error message or stack. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { /* reported server-side; nothing sensitive is logged in the browser */ }, [error]);
  return (
    <main id="main" className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-xl font-bold text-navy">Une erreur inattendue s’est produite</h1>
      <p className="max-w-md text-sm text-muted">Vos données ne sont pas affectées. Réessayez ; si le problème persiste, communiquez la référence ci-dessous.</p>
      {error.digest ? <code className="font-mono text-xs text-graphite">{error.digest}</code> : null}
      <Button onClick={reset}>Réessayer</Button>
    </main>
  );
}
