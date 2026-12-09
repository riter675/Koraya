import { Badge } from "@/components/ui/Badge";
import { MATCH_LEVEL, MATCH_STATUS, statusOf } from "@/lib/formatting/status";

/** Reconciliation state of a transaction or a match, with level and confidence when known. */
export function ReconciliationStatus(props: { reconciled: boolean } | { status: string; level?: string | null; confidence?: number | null }) {
  if ("reconciled" in props) {
    return props.reconciled ? <Badge tone="success">Rapprochée</Badge> : <Badge tone="neutral">Non rapprochée</Badge>;
  }
  const s = statusOf(MATCH_STATUS, props.status);
  const level = props.level ? statusOf(MATCH_LEVEL, props.level).label : null;
  return (
    <span className="inline-flex items-center gap-2">
      <Badge tone={s.tone}>{s.label}</Badge>
      {level ? (
        <span className="text-xs text-muted">
          {level}
          {props.confidence != null ? <span className="tabular"> · confiance {props.confidence} %</span> : null}
        </span>
      ) : null}
    </span>
  );
}
