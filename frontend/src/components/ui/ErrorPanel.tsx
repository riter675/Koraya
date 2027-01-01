"use client";
import { AlertOctagon, Check, Copy, RotateCw } from "lucide-react";
import { isApiError } from "@/lib/errors/api-error";
import { errorMessage } from "@/lib/errors/messages";
import { useCopy } from "@/lib/useCopy";
import { Button } from "./Button";

/** Error with the backend traceId, copyable for support, and an optional retry. */
export function ErrorPanel({ error, onRetry, title = "Impossible de charger ces données" }: { error: unknown; onRetry?: () => void; title?: string }) {
  const traceId = isApiError(error) ? error.traceId : undefined;
  const { state, copy } = useCopy();
  return (
    <div role="alert" className="flex gap-3 rounded-lg border border-danger/30 bg-danger-soft/60 p-4 text-sm">
      <AlertOctagon aria-hidden className="mt-0.5 size-5 shrink-0 text-danger" />
      <div className="flex min-w-0 flex-col gap-2">
        <p className="font-semibold text-navy">{title}</p>
        <p className="text-ink">{errorMessage(error)}</p>
        {traceId ? (
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
            Référence support <code className="font-mono text-ink">{traceId}</code>
            <button type="button" className="k-hit inline-flex items-center gap-1 rounded-xs px-1 underline-offset-2 hover:underline"
              onClick={() => void copy(traceId)}>
              {state === "copied" ? <Check aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}
              <span aria-live="polite">{state === "copied" ? "Copiée" : state === "failed" ? "Copie impossible, notez-la" : "Copier"}</span>
            </button>
          </p>
        ) : null}
        {onRetry ? (
          <div><Button variant="secondary" size="sm" onClick={onRetry}><RotateCw aria-hidden className="size-4" />Réessayer</Button></div>
        ) : null}
      </div>
    </div>
  );
}

/** Inline form-level error (role=alert so screen readers announce it on submit). */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  const traceId = isApiError(error) ? error.traceId : undefined;
  return (
    <div role="alert" className="rounded-sm border border-danger/30 bg-danger-soft/60 px-3 py-2 text-sm text-danger">
      {errorMessage(error)}
      {traceId ? <span className="mt-1 block font-mono text-xs text-muted">Réf. {traceId}</span> : null}
    </div>
  );
}
