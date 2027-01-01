import { Badge } from "@/components/ui/Badge";
import { IMPORT_STATUS, statusOf } from "@/lib/formatting/status";

interface Job {
  status?: string;
  totalRows?: number | null;
  acceptedRows?: number | null;
  duplicateRows?: number | null;
  rejectedRows?: number | null;
  failureReason?: string | null;
}

/** Refusals are written for people by the backend; a processing failure carries a technical class name, said here in words. */
export function failureText(reason: string): string {
  return reason.startsWith("Processing error") ? "Le traitement s'est interrompu sur une erreur technique. Aucune ligne n'a été importée par cette tentative." : reason;
}

/**
 * Outcome of an import as the backend reports it: accepted, duplicate and rejected rows. While the job is pending
 * or processing the backend gives no row counts, so no fake percentage is shown: an indeterminate bar instead.
 */
export function ImportProgress({ job }: { job: Job }) {
  const s = statusOf(IMPORT_STATUS, job.status);
  const running = job.status === "PENDING" || job.status === "PROCESSING";
  const total = job.totalRows ?? 0;
  const seg = (n: number | null | undefined) => (total > 0 ? `${((n ?? 0) / total) * 100}%` : "0%");
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Badge tone={s.tone}>{s.label}</Badge>
        {!running && total > 0 ? <span className="text-xs text-muted tabular">{total.toLocaleString("fr-FR")} lignes</span> : null}
      </div>
      {running ? (
        <div role="progressbar" aria-label="Import en cours" aria-busy="true" className="relative h-1.5 overflow-hidden rounded-full bg-line">
          <span className="absolute inset-y-0 w-1/3 animate-[k-indeterminate_1.4s_var(--ease-architect)_infinite] rounded-full bg-forest" />
        </div>
      ) : total > 0 ? (
        <>
          <div aria-hidden className="k-track flex h-1.5 overflow-hidden rounded-full">
            <span className="bg-success" style={{ width: seg(job.acceptedRows) }} />
            <span className="bg-sand" style={{ width: seg(job.duplicateRows) }} />
            <span className="bg-danger" style={{ width: seg(job.rejectedRows) }} />
          </div>
          <dl className="grid grid-cols-3 gap-2 text-xs">
            <div><dt className="text-muted">Acceptées</dt><dd className="font-semibold text-success tabular">{(job.acceptedRows ?? 0).toLocaleString("fr-FR")}</dd></div>
            <div><dt className="text-muted">Doublons</dt><dd className="font-semibold text-ink tabular">{(job.duplicateRows ?? 0).toLocaleString("fr-FR")}</dd></div>
            <div><dt className="text-muted">Rejetées</dt><dd className={`font-semibold tabular ${job.rejectedRows ? "text-danger" : "text-ink"}`}>{(job.rejectedRows ?? 0).toLocaleString("fr-FR")}</dd></div>
          </dl>
        </>
      ) : null}
      {job.failureReason ? <p className="text-xs text-danger">{failureText(job.failureReason)}</p> : null}
    </div>
  );
}
