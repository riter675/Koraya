"use client";
import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { isApiError } from "@/lib/errors/api-error";
import { errorMessage, hasKnownMessage } from "@/lib/errors/messages";

/**
 * Skeleton in the shape of what loads; it appears after 300 ms so fast answers never flash. Shapes are classes,
 * not inline sizes: the CSP blocks inline style attributes.
 */
export function Skeleton({ shape }: { shape: "label" | "figure" | "line" | "block" }) {
  return <div className="ps-skeleton" data-shape={shape} aria-hidden />;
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
    // A business refusal (409/422) with a known code says exactly what to change: show the backend's reason in French.
    if ((error.status === 409 || error.status === 422) && error.code !== "CONCURRENT_MODIFICATION" && hasKnownMessage(error.code)) {
      return { title: errorMessage(error), hint: "Rien n'a été enregistré. Corrigez, puis réessayez." };
    }
    if (error.status === 0) return { title: "Pas de connexion au serveur.", hint: "Vérifiez votre connexion, puis réessayez. Rien n'a été enregistré en double." };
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
