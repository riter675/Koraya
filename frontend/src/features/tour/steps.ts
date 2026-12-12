import type { Permission, PermissionSet } from "@/lib/permissions";

export interface TourStep {
  id: string;
  /** `data-tour` value of the element to point at; none for a centred step. */
  target?: string;
  title: string;
  body: (p: PermissionSet) => string;
  /** Shown only when the person holds one of these permissions (the same rule as the navigation). */
  needs?: Permission[];
}

/**
 * The tour follows what this person can actually do: steps for screens their role cannot open are left out, and the
 * wording changes with what they can do there (approve, declare, only read).
 */
export const STEPS: TourStep[] = [
  {
    id: "welcome", title: "Bienvenue dans KORAYA",
    body: () => "En une minute, voici où se trouvent les écrans utiles pour votre rôle. Vous pouvez passer la visite à tout moment et la reprendre depuis l'Aide.",
  },
  {
    id: "overview", target: "nav-overview", title: "Vue d'ensemble",
    body: () => "Votre point de départ : les soldes, les flux du mois et surtout ce qui attend une action de votre part.",
  },
  {
    id: "imports", target: "nav-imports", title: "Imports de relevés", needs: ["IMPORT_READ"],
    body: (p) => p.has("IMPORT_CREATE")
      ? "Importez vos relevés bancaires ou Mobile Money (CSV ou XLSX). Chaque ligne refusée est expliquée, et rien n'est importé deux fois."
      : "Retrouvez ici les relevés importés par votre équipe et le détail de chaque import.",
  },
  {
    id: "reconciliation", target: "nav-reconciliation", title: "Rapprochement", needs: ["RECONCILIATION_READ"],
    body: (p) => p.has("RECONCILIATION_APPROVE")
      ? "KORAYA compare le relevé et vos livres et vous propose des correspondances. Vous les validez ; les écarts deviennent des exceptions à traiter."
      : "Consultez les correspondances entre relevés et livres, et les écarts encore ouverts.",
  },
  {
    id: "expenses", target: "nav-expenses", title: "Dépenses", needs: ["EXPENSE_READ"],
    body: (p) => p.has("EXPENSE_APPROVE")
      ? "Les dépenses soumises par l'équipe arrivent ici. Le bouton « À approuver » les filtre : vous approuvez ou refusez avec un motif."
      : p.has("EXPENSE_CREATE")
        ? "Déclarez une dépense avec son justificatif. Une autre personne l'approuve, puis le paiement est enregistré."
        : "Consultez les dépenses de l'organisation et leur état d'approbation.",
  },
  {
    id: "budgets", target: "nav-budgets", title: "Budgets", needs: ["BUDGET_READ"],
    body: () => "Chaque budget montre ce qui est consommé, engagé et encore disponible, et prévient avant un dépassement.",
  },
  {
    id: "reports", target: "nav-reports", title: "Rapports", needs: ["REPORT_READ"],
    body: (p) => p.has("REPORT_EXPORT") ? "Flux, soldes et dépenses par période, exportables pour votre comptabilité." : "Flux, soldes et dépenses par période.",
  },
  {
    id: "audit", target: "nav-audit", title: "Journal d'audit", needs: ["AUDIT_READ"],
    body: () => "Chaque action importante est tracée : qui, quoi, quand. Utile pour un contrôle ou un audit.",
  },
  {
    id: "members", target: "nav-members", title: "Membres", needs: ["MEMBER_MANAGE"],
    body: () => "Invitez vos collègues et donnez à chacun le rôle qui correspond à son travail. Le rôle décide de ce qu'il voit et peut faire.",
  },
  {
    id: "help", target: "help", title: "Aide et réclamations",
    body: () => "Les réponses aux questions fréquentes, un formulaire pour nous écrire, et le bouton pour revoir cette visite. Votre thème se choisit dans « Mon compte ».",
  },
];

export const stepsFor = (p: PermissionSet) => STEPS.filter((s) => !s.needs || p.any(...s.needs));
