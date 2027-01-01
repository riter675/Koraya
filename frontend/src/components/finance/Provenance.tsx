import { cx } from "@/lib/cx";

export type ProvenanceKind = "imported" | "declared" | "estimated";

const WORDS: Record<ProvenanceKind, { word: string; meaning: string }> = {
  imported: { word: "Importé", meaning: "Lu dans un relevé que vous avez importé." },
  declared: { word: "Déclaré", meaning: "Saisi par une personne, pas lu dans un relevé." },
  estimated: { word: "Estimé", meaning: "Calculé à partir de ce qui a été déclaré." },
};

/**
 * Where a figure comes from: the mark shown on the public site (solid, outlined, striped) and always its word, so
 * neither colour nor shape is the only carrier.
 */
export function Provenance({ kind, className }: { kind: ProvenanceKind; className?: string }) {
  const { word, meaning } = WORDS[kind];
  return (
    <span className={cx("inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap", className)} title={meaning}>
      <span aria-hidden className="k-provenance k-provenance-small" data-kind={kind} />{word}
    </span>
  );
}
