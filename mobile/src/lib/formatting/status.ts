// Copied from frontend/src/lib/formatting/status.ts. Keep both copies identical below this line (see mobile/README.md).
/**
 * Status vocabulary, taken from the backend's database constraints (V*.sql CHECKs) and enums. Each status has a
 * French label and a tone; components always render the label next to the colour (never colour alone).
 */
export type Tone = "success" | "warning" | "danger" | "info" | "pending" | "neutral";
export interface StatusInfo { label: string; tone: Tone }

const S = (label: string, tone: Tone): StatusInfo => ({ label, tone });

export const IMPORT_STATUS: Record<string, StatusInfo> = {
  PENDING: S("En attente", "pending"),
  PROCESSING: S("En cours", "info"),
  COMPLETED: S("Terminé", "success"),
  COMPLETED_WITH_ERRORS: S("Terminé avec erreurs", "warning"),
  REJECTED: S("Rejeté", "danger"),
  FAILED: S("Échec", "danger"),
};

export const MATCH_STATUS: Record<string, StatusInfo> = {
  PROPOSED: S("Proposé", "pending"),
  CONFIRMED: S("Confirmé", "success"),
  REJECTED: S("Rejeté", "danger"),
  SUPERSEDED: S("Remplacé", "neutral"),
  REVERSED: S("Annulé", "warning"),
};

/**
 * The level names the matching criterion the engine used, not how close the pair is: an EXACT (reference)
 * proposal can still carry an amount difference, shown separately.
 */
export const MATCH_LEVEL: Record<string, StatusInfo> = {
  EXACT: S("Même référence", "info"),
  STRONG: S("Même montant", "info"),
  APPROXIMATE: S("Approchant", "warning"),
  MANUAL: S("Manuel", "neutral"),
};

export const EXCEPTION_STATUS: Record<string, StatusInfo> = {
  OPEN: S("Ouverte", "warning"),
  RESOLVED: S("Résolue", "success"),
};

export const EXCEPTION_TYPE: Record<string, string> = {
  MISSING_IN_BOOKS: "Absente des livres",
  MISSING_IN_STATEMENT: "Absente du relevé",
  AMOUNT_MISMATCH: "Écart de montant",
  DATE_MISMATCH: "Écart de date",
  MULTIPLE_CANDIDATES: "Plusieurs candidats",
  REFERENCE_MISSING: "Référence manquante",
};

export const EXPENSE_STATUS: Record<string, StatusInfo> = {
  DRAFT: S("Brouillon", "neutral"),
  SUBMITTED: S("Soumise", "pending"),
  APPROVED: S("Approuvée", "info"),
  REJECTED: S("Rejetée", "danger"),
  PAID: S("Paiement enregistré", "success"),
  CANCELLED: S("Annulée", "neutral"),
};

export const BUDGET_HEALTH: Record<string, StatusInfo> = {
  OK: S("Dans le budget", "success"),
  WARNING: S("Proche du plafond", "warning"),
  OVERCOMMITTED: S("Dépassement en attente", "warning"),
  EXCEEDED: S("Dépassé", "danger"),
};

export const DELIVERY_STATUS: Record<string, StatusInfo> = {
  PENDING: S("En attente", "pending"),
  FAILED: S("Échec (nouvel essai prévu)", "warning"),
  SUCCEEDED: S("Livrée", "success"),
  DEAD: S("Abandonnée", "danger"),
};

export const SOURCE_TYPE: Record<string, string> = {
  BANK: "Banque",
  MOBILE_MONEY: "Mobile money",
  PAYMENT_PROVIDER: "Prestataire de paiement",
  INTERNAL_BOOKS: "Livres internes",
  OTHER: "Autre",
};

export const AUDIT_OUTCOME: Record<string, StatusInfo> = {
  SUCCESS: S("Réussi", "success"),
  FAILURE: S("Échec", "danger"),
  DENIED: S("Refusé", "warning"),
};

export const VERIFICATION_STATUS: Record<string, StatusInfo> = {
  UNVERIFIED: S("Non vérifiée", "neutral"),
  PENDING: S("Vérification en cours", "pending"),
  VERIFIED: S("Vérifiée", "success"),
  REJECTED: S("Vérification refusée", "danger"),
};

export function statusOf(map: Record<string, StatusInfo>, value: string | null | undefined): StatusInfo {
  return (value && map[value]) || S(value ?? "Inconnu", "neutral");
}
