"use client";
import { formatFileSize } from "@/lib/formatting/file-size";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCw } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ImportProgress } from "@/components/finance/ImportProgress";
import { TransactionReference } from "@/components/finance/TransactionReference";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { DataTable, Panel } from "@/components/ui/DataTable";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { Pagination } from "@/components/ui/Pagination";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useAccounts } from "@/features/financial-data/queries";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { formatDateTime } from "@/lib/formatting/dates";

const ROW_ERRORS: Record<string, string> = {
  INVALID_DATE: "Date invalide", INVALID_AMOUNT: "Montant invalide", INVALID_AMOUNT_PRECISION: "Trop de décimales",
  INVALID_CURRENCY: "Devise invalide", CURRENCY_MISMATCH: "Devise différente de celle du compte",
  INVALID_REFERENCE: "Référence invalide", MISSING_AMOUNT: "Montant manquant", MISSING_DATE: "Date manquante",
  MISSING_DESCRIPTION: "Libellé manquant", ZERO_AMOUNT: "Montant nul", DATE_OUT_OF_RANGE: "Date hors période",
  AMBIGUOUS_AMOUNT: "Débit et crédit remplis", DUPLICATE: "Doublon (déjà importé)", NO_DATA: "Aucune ligne de données",
  MISSING_COLUMNS: "Colonnes absentes", INVALID_HEADER: "En-tête invalide", EMPTY_FILE: "Fichier vide",
  INVALID_ENCODING: "Encodage invalide", MALFORMED_CSV: "CSV mal formé", CORRUPTED_FILE: "Fichier illisible",
  TOO_MANY_ROWS: "Trop de lignes",
};

export function ImportDetail() {
  const { importId } = useParams<{ importId: string }>();
  const { orgId, permissions } = useOrganization();
  const qc = useQueryClient();
  const accounts = useAccounts(orgId);
  const [page, setPage] = useState(0);
  const job = useQuery({
    queryKey: keys.scoped(orgId, "imports", "detail", importId),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/imports/{id}", { params: { path: { orgId, id: importId } } })),
    refetchInterval: (q) => (["PENDING", "PROCESSING"].includes(q.state.data?.status ?? "") ? 2000 : false),
  });
  const done = job.data && !["PENDING", "PROCESSING"].includes(job.data.status ?? "");
  const errors = useQuery({
    queryKey: keys.scoped(orgId, "imports", "errors", importId, page), enabled: Boolean(done),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/imports/{id}/errors", { params: { path: { orgId, id: importId }, query: { page, size: 50 } } })),
    placeholderData: (p) => p,
  });
  const retry = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/organizations/{orgId}/imports/{id}/retry", { params: { path: { orgId, id: importId } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.scoped(orgId, "imports") }),
  });

  if (job.isPending) return <TableSkeleton />;
  if (job.isError) return <ErrorPanel error={job.error} onRetry={() => void job.refetch()} />;
  const j = job.data;
  const account = accounts.data?.find((a) => a.id === j.accountId);
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Import" title={j.fileName ?? "Import"}
        description={<>Compte {account ? <strong>{account.name} ({account.currency})</strong> : "compte inconnu"} · {j.format} · {formatFileSize(j.fileSize)}</>}
        actions={j.status === "FAILED" && permissions.has("IMPORT_CREATE") ? <Button variant="secondary" loading={retry.isPending} onClick={() => retry.mutate()}><RotateCw aria-hidden className="size-4" />Relancer</Button> : null} />
      <FormError error={retry.error} />
      {done ? (
        <div className="mb-6 flex flex-wrap gap-2">
          {(j.acceptedRows ?? 0) > 0 ? <ButtonLink href={`/app/${orgId}/transactions?importJobId=${j.id}`}>Voir les transactions importées</ButtonLink> : null}
          {(j.acceptedRows ?? 0) > 0 && permissions.has("RECONCILIATION_MATCH") ? <ButtonLink href={`/app/${orgId}/reconciliation`} variant="secondary">Passer au rapprochement</ButtonLink> : null}
          {(j.status === "REJECTED" || (j.rejectedRows ?? 0) > 0) && permissions.has("IMPORT_CREATE") ? <ButtonLink href={`/app/${orgId}/imports/new?account=${j.accountId}`} variant="secondary">Importer un fichier corrigé</ButtonLink> : null}
        </div>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <Panel className="flex flex-col gap-5 p-5">
          <ImportProgress job={j} />
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted">Créé</dt><dd className="tabular">{formatDateTime(j.createdAt)}</dd>
            <dt className="text-muted">Démarré</dt><dd className="tabular">{formatDateTime(j.startedAt)}</dd>
            <dt className="text-muted">Terminé</dt><dd className="tabular">{formatDateTime(j.completedAt)}</dd>
            <dt className="text-muted">Tentatives de traitement</dt><dd className="tabular">{j.attempts ?? 0}</dd>
            <dt className="text-muted">Lignes invalides</dt><dd>{j.allowPartial ? "Écartées, les lignes valides sont importées" : "Import refusé en entier dès qu'une ligne est invalide"}</dd>
            <dt className="text-muted">Analyse antivirus</dt><dd>{scanLabel(j.scanStatus)}</dd>
            <dt className="text-muted" title="Calculée à la réception : elle prouve que le fichier n'a pas changé depuis.">Empreinte du fichier</dt><dd><TransactionReference value={j.fileSha256} label="Empreinte du fichier (SHA-256)" /></dd>
          </dl>
        </Panel>
        <Panel>
          <h2 className="border-b border-line px-4 py-3 text-sm font-semibold text-navy">Lignes rejetées et doublons</h2>
          {!done ? <p role="status" className="p-4 text-sm text-muted">Traitement en cours… cette page se met à jour automatiquement.</p>
            : errors.isPending ? <TableSkeleton rows={3} cols={3} />
            : errors.isError ? <div className="p-4"><ErrorPanel error={errors.error} onRetry={() => void errors.refetch()} /></div>
            : (errors.data.items ?? []).length === 0 ? <p className="p-4 text-sm text-muted">Aucune ligne rejetée, aucun doublon.</p> : (
              <>
                <DataTable<Schemas["ImportErrorView"]> caption="Lignes rejetées et doublons" rows={errors.data.items ?? []} rowKey={(e) => `${e.rowNumber}-${e.code}`}
                  columns={[
                    { key: "row", header: "Ligne", cell: (e) => <span className="font-mono">{e.rowNumber}</span> },
                    { key: "code", header: "Motif", cell: (e) => <><p className="font-medium">{ROW_ERRORS[e.code ?? ""] ?? e.code}</p><p className="text-xs text-muted">{e.message}</p></> },
                    { key: "raw", header: "Contenu", secondary: true, cell: (e) => e.rawRow ? <code className="block max-w-md truncate font-mono text-xs text-muted" title={JSON.stringify(e.rawRow)}>{Object.values(e.rawRow).map(String).join(" · ")}</code> : <span className="text-muted">Vide</span> },
                  ]} />
                <Pagination page={errors.data.page ?? 0} totalPages={errors.data.totalPages ?? 0} totalItems={errors.data.totalItems ?? 0} size={errors.data.size ?? 50} onPage={setPage} />
              </>
            )}
        </Panel>
      </div>
    </>
  );
}

/** Says exactly what was checked: a file is never presented as scanned when no engine is configured. */
function scanLabel(status: string | undefined): string {
  switch (status) {
    case "CLEAN": return "Analysé, aucune menace détectée";
    case "NOT_CONFIGURED": return "Non analysé (aucun antivirus configuré)";
    default: return status ?? "Inconnu";
  }
}
