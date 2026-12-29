"use client";
import { TriangleAlert, WifiOff } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { isApiError } from "@/lib/errors/api-error";
import { errorMessage, hasKnownMessage } from "@/lib/errors/messages";

/**
 * Skeleton in the shape of what loads; it appears after 300 ms so fast answers never flash. Shapes are classes,
 * not inline sizes: the CSP blocks inline style attributes.
 */
export function Skeleton({ shape }: { shape: "label" | "figure" | "line" | "block" | "month" | "chart" | "identity" | "pockets" | "story" }) {
  return <div className="ps-skeleton" data-shape={shape} aria-hidden />;
}

/** How long a skeleton stays silent: past it, a sentence says what is loading (P2 states board). */
export const SLOW_AFTER_MS = 3000;

/**
 * Skeletons in the shape of what loads, then, past 3 s, one sentence saying what is still loading, for screen readers
 * too (the skeletons themselves are hidden from them).
 */
export function Loading({ what, children }: { what: string; children: ReactNode }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="ps-stack" data-gap="12" aria-busy="true">
      {children}
      <p className="ps-support" role="status">{slow ? `Chargement ${what}… La connexion est lente, rien n'est perdu.` : ""}</p>
    </div>
  );
}

const subscribe = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => { window.removeEventListener("online", onChange); window.removeEventListener("offline", onChange); };
};

/** The device's own view of the network; the server render assumes online, so nothing flashes on first paint. */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/**
 * Shown while the device is offline. The figures on screen stay those of the last answer; nothing is queued: a write
 * fails at once (data.ts SEND_NOW) and is retried by the person, with the same idempotency key.
 */
export function OfflineBanner() {
  const online = useOnline();
  return (
    <div role="status" className="ps-offline-slot">
      {online ? null : (
        <div className="ps-banner" data-tone="info">
          <WifiOff aria-hidden size={22} className="ps-banner-icon" />
          <div className="ps-grow">
            <p className="ps-body">Hors ligne.</p>
            <p className="ps-support">Les chiffres affichés sont ceux de votre dernière connexion. Rien ne peut être enregistré avant le retour du réseau ; un nouvel essai ne crée jamais de doublon.</p>
          </div>
        </div>
      )}
    </div>
  );
}

/** Icon + what happened + what to do (components.md). A conflict never overwrites silently. */
export function ErrorBanner({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { title, hint } = describe(error);
  return (
    <div className="ps-banner" data-tone="danger" role="alert">
      <TriangleAlert aria-hidden size={22} className="ps-banner-icon" />
      <div className="ps-grow">
        <p className="ps-body">{title}</p>
        <p className="ps-support">{hint}</p>
        {isApiError(error) && error.traceId ? <p className="ps-caption">Réf. {error.traceId}</p> : null}
      </div>
      {onRetry ? <button type="button" className="ps-button" data-variant="quiet" data-size="small" onClick={onRetry}>Réessayer</button> : null}
    </div>
  );
}

function describe(error: unknown): { title: string; hint: string } {
  if (isApiError(error)) {
    // A refusal with a known code (400 for a wrong password or code, 409/422 for a business rule) says exactly what to
    // change: show the backend's reason in French.
    if ([400, 409, 422].includes(error.status) && error.code !== "CONCURRENT_MODIFICATION" && hasKnownMessage(error.code)) {
      return { title: errorMessage(error), hint: "Rien n'a été enregistré. Corrigez, puis réessayez." };
    }
    if (error.status === 0) return { title: "Pas de connexion au serveur.", hint: "Vérifiez votre connexion, puis réessayez. Rien n'a été enregistré en double." };
    // If-Match refused (P3.6): the form keeps what was typed, and the page refetches the saved version (onSettled), shown above.
    if (error.code === "CONCURRENT_MODIFICATION") {
      return { title: "Cette opération a changé ailleurs.", hint: "Rien n'a été enregistré et votre saisie est gardée. La version enregistrée est maintenant affichée au-dessus : comparez, puis enregistrez de nouveau ou fermez." };
    }
    if (error.status === 409) return { title: "Ces données ont changé entre-temps.", hint: "Rechargez pour voir la dernière version avant de recommencer." };
    if (error.status === 404) return { title: "Introuvable.", hint: "L'élément n'existe plus ou n'est pas accessible." };
    if (error.status >= 500) return { title: "Le serveur n'a pas pu répondre.", hint: "Réessayez dans un instant." };
  }
  return { title: "Une erreur est survenue.", hint: "Réessayez ; si cela continue, notez la référence ci-dessous." };
}

/** One illustration (or none), one sentence, one action. */
/** `level` makes the title a heading when the empty state is the whole page (it then carries the page's h1). */
export function EmptyState({ title, text, action, level }: { title: string; text: string; action?: ReactNode; level?: 1 | 2 }) {
  const Title = level ? (`h${level}` as const) : "p";
  return (
    <div className="ps-card ps-empty">
      <Title className="ps-heading">{title}</Title>
      <p className="ps-support">{text}</p>
      {action}
    </div>
  );
}
