import { TriangleAlert } from "lucide-react";
import { isApiError } from "@/lib/errors/api-error";
import type { Operation, TransferLookup } from "../data";

/**
 * Shown when transfer details on screen could not be loaded. A read failed, nothing was written: unlike ErrorBanner
 * (made for saves), it says the amounts shown stay right and only the other side and the fee are missing.
 */
export function TransferDetailsNotice({ lookup, rows }: { lookup: TransferLookup; rows: readonly Operation[] }) {
  // Counted on the rows actually shown (the home looks up more rows than it shows, to collapse transfer legs).
  const shown = new Set(rows.map((r) => r.transferId).filter(Boolean));
  const n = lookup.failedIds.filter((id) => shown.has(id)).length;
  if (n === 0) return null;
  return (
    <div className="ps-banner" data-tone="danger" role="alert">
      <TriangleAlert aria-hidden size={22} className="ps-banner-icon" />
      <div className="ps-grow">
        <p className="ps-body">{n === 1 ? "Les détails d'un virement n'ont pas pu être chargés." : `Les détails de ${n} virements n'ont pas pu être chargés.`}</p>
        <p className="ps-support">L&apos;autre compte et les frais manquent sur {n === 1 ? "cette ligne" : "ces lignes"} ; les montants affichés restent exacts.</p>
        {isApiError(lookup.error) && lookup.error.traceId ? <p className="ps-caption">Réf. {lookup.error.traceId}</p> : null}
      </div>
      <button type="button" className="ps-button" data-variant="quiet" data-size="small" onClick={lookup.retry}>Réessayer</button>
    </div>
  );
}
