/**
 * Permissions come from the backend (`myPermissions` on the organization); the UI never derives them from role
 * names. Hiding a control is a convenience: the backend authorizes every call regardless.
 */
export const PERMISSIONS = [
  "ORG_READ", "ORG_UPDATE", "MEMBER_READ", "MEMBER_MANAGE", "SOURCE_READ", "SOURCE_MANAGE", "IMPORT_READ",
  "IMPORT_CREATE", "TRANSACTION_READ", "TRANSACTION_ANNOTATE", "TRANSACTION_EXPORT", "CATEGORY_MANAGE",
  "RECONCILIATION_READ", "RECONCILIATION_MATCH", "RECONCILIATION_APPROVE", "RECONCILIATION_REVERSE", "REPORT_READ",
  "REPORT_EXPORT", "AUDIT_READ", "SUPPLIER_READ", "SUPPLIER_MANAGE", "EXPENSE_READ", "EXPENSE_CREATE",
  "EXPENSE_APPROVE", "EXPENSE_RECORD_PAYMENT", "BUDGET_READ", "BUDGET_MANAGE", "API_KEY_MANAGE", "WEBHOOK_MANAGE",
  "TRANSACTION_RECORD", "BALANCE_READ", "BALANCE_DECLARE",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export class PermissionSet {
  private readonly set: ReadonlySet<string>;
  constructor(perms: ReadonlyArray<string> | null | undefined) {
    this.set = new Set(perms ?? []);
  }
  has(p: Permission): boolean {
    return this.set.has(p);
  }
  any(...ps: Permission[]): boolean {
    return ps.some((p) => this.set.has(p));
  }
  all(...ps: Permission[]): boolean {
    return ps.every((p) => this.set.has(p));
  }
  get size(): number {
    return this.set.size;
  }
}

export const ROLE_LABELS: Record<string, string> = {
  OWNER: "Propriétaire",
  ADMINISTRATOR: "Administrateur",
  FINANCE_MANAGER: "Responsable financier",
  ACCOUNTANT: "Comptable",
  OPERATOR: "Opérateur",
  AUDITOR: "Auditeur",
  VIEWER: "Lecteur",
};

/** What a role is for, in one sentence (from authorization/Permissions.kt). Help when choosing; the backend decides. */
export const ROLE_HELP: Record<string, string> = {
  OWNER: "Tout faire, y compris gérer les membres et les autres propriétaires.",
  ADMINISTRATOR: "Tout faire dans l'organisation, y compris gérer les membres.",
  FINANCE_MANAGER: "Gérer les comptes et les budgets, valider les rapprochements, approuver les dépenses.",
  ACCOUNTANT: "Importer, proposer des rapprochements, déclarer des dépenses et enregistrer leurs paiements. N'approuve rien.",
  OPERATOR: "Importer des relevés et déclarer des dépenses. Ne voit ni les rapports ni les budgets.",
  AUDITOR: "Tout consulter, journal d'audit compris, et exporter. Ne modifie rien.",
  VIEWER: "Consulter les données et les rapports. Ne voit ni les imports ni le journal d'audit.",
};

/** Backend rank order (authorization/Permissions.kt), highest first, for role pickers. */
export const ROLES_BY_RANK = ["OWNER", "ADMINISTRATOR", "FINANCE_MANAGER", "ACCOUNTANT", "OPERATOR", "AUDITOR", "VIEWER"] as const;

/** What each permission allows, in words (API key scopes, role explanations). The code stays shown for developers. */
export const PERMISSION_LABELS: Record<Permission, string> = {
  ORG_READ: "Voir l'organisation", ORG_UPDATE: "Modifier l'organisation", MEMBER_READ: "Voir les membres", MEMBER_MANAGE: "Gérer les membres",
  SOURCE_READ: "Voir les sources et comptes", SOURCE_MANAGE: "Gérer les sources et comptes", IMPORT_READ: "Voir les imports",
  IMPORT_CREATE: "Importer des relevés", TRANSACTION_READ: "Voir les transactions", TRANSACTION_ANNOTATE: "Annoter les transactions",
  TRANSACTION_EXPORT: "Exporter les transactions", CATEGORY_MANAGE: "Gérer les catégories", RECONCILIATION_READ: "Voir les rapprochements",
  RECONCILIATION_MATCH: "Proposer des rapprochements", RECONCILIATION_APPROVE: "Valider des rapprochements",
  RECONCILIATION_REVERSE: "Annuler des rapprochements", REPORT_READ: "Voir les rapports", REPORT_EXPORT: "Exporter les rapports",
  AUDIT_READ: "Consulter le journal d'audit", SUPPLIER_READ: "Voir les fournisseurs", SUPPLIER_MANAGE: "Gérer les fournisseurs",
  EXPENSE_READ: "Voir les dépenses", EXPENSE_CREATE: "Déclarer des dépenses", EXPENSE_APPROVE: "Approuver des dépenses",
  EXPENSE_RECORD_PAYMENT: "Enregistrer des paiements", BUDGET_READ: "Voir les budgets", BUDGET_MANAGE: "Gérer les budgets",
  API_KEY_MANAGE: "Gérer les clés d'API", WEBHOOK_MANAGE: "Gérer les webhooks",
  TRANSACTION_RECORD: "Déclarer et corriger ses opérations", BALANCE_READ: "Voir ses soldes", BALANCE_DECLARE: "Déclarer ses soldes",
};
