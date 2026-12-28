"use client";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/ErrorPanel";
import { useSession } from "@/features/session/useSession";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { AuthFrame } from "./AuthFrame";

/**
 * The token stays in the address bar until the invitation is accepted: a person who is not signed in goes through
 * the login page and comes back here with it. It is removed as soon as it has been used.
 */
export function AcceptInvitation() {
  const session = useSession();
  const router = useRouter();
  const qc = useQueryClient();
  const token = useSearchParams().get("token");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function accept() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const r = await unwrap(api.POST("/api/v1/invitations/accept", { body: { token } }));
      window.history.replaceState(null, "", "/invitations/accept");
      await qc.invalidateQueries({ queryKey: keys.orgs() });
      router.replace(r.organizationId ? `/app/${r.organizationId}` : "/app");
    } catch (e) { setError(e); } finally { setBusy(false); }
  }

  const here = typeof window === "undefined" ? "/invitations/accept" : window.location.pathname + window.location.search;
  return (
    <AuthFrame eyebrow="Invitation" title="Rejoindre une organisation" intro="Une organisation vous invite à rejoindre son espace KORAYA.">
      {token === null ? <p className="text-sm text-muted">Ce lien d&apos;invitation est incomplet.</p>
        : session.isPending ? <p role="status" className="text-sm text-muted">Chargement…</p>
        : !session.data?.authenticated ? (
          <div className="flex flex-col gap-3 text-sm">
            <p>Connectez-vous avec l&apos;adresse e-mail qui a reçu l&apos;invitation, ou créez un compte avec cette adresse.</p>
            <Link href={`/login?next=${encodeURIComponent(here)}`} className="inline-flex min-h-11 items-center justify-center rounded-action bg-forest px-5 shadow-action font-medium text-on-forest hover:bg-forest-hover">Se connecter pour accepter</Link>
            <Link href="/register" className="text-center font-semibold text-link underline-offset-4 hover:underline">Créer un compte</Link>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <FormError error={error} />
            <p className="text-sm">Connecté en tant que <strong>{session.data.user?.email}</strong>.</p>
            <Button onClick={accept} size="lg" loading={busy} className="w-full">Accepter l&apos;invitation</Button>
          </div>
        )}
    </AuthFrame>
  );
}
