import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./Button";

interface Props {
  page: number; // 0-based, as the backend
  totalPages: number;
  totalItems: number;
  size: number;
  onPage: (page: number) => void;
}

export function Pagination({ page, totalPages, totalItems, size, onPage }: Props) {
  if (totalItems === 0) return null;
  const first = page * size + 1;
  const last = Math.min(totalItems, (page + 1) * size);
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-4 border-t border-line px-4 py-3 text-sm text-muted">
      <p className="tabular">{first === last ? first.toLocaleString("fr-FR") : `${first.toLocaleString("fr-FR")} à ${last.toLocaleString("fr-FR")}`} sur {totalItems.toLocaleString("fr-FR")}</p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 0} onClick={() => onPage(page - 1)} aria-label="Page précédente">
          <ChevronLeft aria-hidden className="size-4" />
        </Button>
        <span className="tabular" aria-current="page">Page {page + 1} / {Math.max(1, totalPages)}</span>
        <Button variant="secondary" size="sm" disabled={page + 1 >= totalPages} onClick={() => onPage(page + 1)} aria-label="Page suivante">
          <ChevronRight aria-hidden className="size-4" />
        </Button>
      </div>
    </nav>
  );
}
