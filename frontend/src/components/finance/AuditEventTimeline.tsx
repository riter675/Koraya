import { Badge } from "@/components/ui/Badge";
import { AUDIT_OUTCOME, statusOf } from "@/lib/formatting/status";
import { auditActionLabel, objectTypeLabel } from "@/lib/formatting/audit";
import { formatDateTime } from "@/lib/formatting/dates";
import { TransactionReference } from "./TransactionReference";

export interface AuditEvent {
  id?: string;
  occurredAt?: string;
  actorUserId?: string | null;
  action?: string;
  objectType?: string | null;
  objectId?: string | null;
  outcome?: string;
  requestId?: string | null;
  metadata?: Record<string, unknown>;
}

/** Append-only audit trail, newest first, as the backend returns it. Metadata is shown as data, never as HTML. */
export function AuditEventTimeline({ events, actorName }: { events: AuditEvent[]; actorName?: (id: string) => string | undefined }) {
  if (events.length === 0) return <p className="text-sm text-muted">Aucun événement pour ces critères.</p>;
  return (
    <ol className="flex flex-col">
      {events.map((e) => {
        const o = statusOf(AUDIT_OUTCOME, e.outcome);
        const meta = e.metadata && Object.keys(e.metadata).length > 0 ? e.metadata : null;
        return (
          <li key={e.id} className="grid grid-cols-[9.5rem_1fr] gap-4 border-b border-line py-3 last:border-0 max-sm:grid-cols-1 max-sm:gap-1">
            <time dateTime={e.occurredAt} className="text-xs text-muted tabular">{formatDateTime(e.occurredAt)}</time>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-navy">{auditActionLabel(e.action)}</span>
                <Badge tone={o.tone}>{o.label}</Badge>
                {e.action ? <code className="font-mono text-2xs text-muted" title="Code de l'action, utilisable dans le filtre">{e.action}</code> : null}
              </p>
              <p className="text-xs text-muted">
                {e.actorUserId ? <>Par {actorName?.(e.actorUserId) ?? <TransactionReference value={e.actorUserId} label="Identifiant" />}</> : "Système"}
                {e.objectType ? <> · {objectTypeLabel(e.objectType)} {e.objectId ? <TransactionReference value={e.objectId} label="Objet" /> : null}</> : null}
              </p>
              {meta ? (
                <details className="text-xs">
                  <summary className="inline-flex min-h-11 min-w-11 cursor-pointer items-center text-link lg:min-h-6">Détails</summary>
                  <pre className="mt-1 overflow-x-auto rounded-sm bg-canvas p-2 font-mono text-[0.7rem] text-ink">{JSON.stringify(meta, null, 2)}</pre>
                </details>
              ) : null}
              {e.requestId ? <p className="text-[0.7rem] text-muted">Référence technique de la requête <span className="font-mono">{e.requestId}</span></p> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
