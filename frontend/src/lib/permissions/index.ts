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

/** Backend rank order (authorization/Permissions.kt), highest first, for role pickers. */
export const ROLES_BY_RANK = ["OWNER", "ADMINISTRATOR", "FINANCE_MANAGER", "ACCOUNTANT", "OPERATOR", "AUDITOR", "VIEWER"] as const;
