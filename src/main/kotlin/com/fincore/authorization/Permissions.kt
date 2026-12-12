package com.fincore.authorization

/** What a tenant is (ADR-0024): a business organization, or the personal space of one person. */
enum class SpaceKind { BUSINESS, PERSONAL }

private val BOTH = setOf(SpaceKind.BUSINESS, SpaceKind.PERSONAL)
private val BUSINESS = setOf(SpaceKind.BUSINESS)
private val PERSONAL = setOf(SpaceKind.PERSONAL)

/**
 * [machineAllowed] = false marks permissions an API key can never carry: administration of members,
 * the organization, keys and webhooks (a leaked key must not be able to entrench itself), and human
 * decisions under the four-eyes rule (approvals, reversals).
 *
 * [spaces] is where a permission exists at all. Outside it the guard refuses whatever the role, so a business
 * feature can never act on a personal space and a personal feature can never act on an organization (ADR-0024).
 */
enum class Permission(val machineAllowed: Boolean = true, val spaces: Set<SpaceKind> = BOTH) {
    ORG_READ, ORG_UPDATE(false, BUSINESS),
    MEMBER_READ(true, BUSINESS), MEMBER_MANAGE(false, BUSINESS),
    SOURCE_READ, SOURCE_MANAGE,
    IMPORT_READ, IMPORT_CREATE,
    TRANSACTION_READ, TRANSACTION_ANNOTATE, TRANSACTION_EXPORT,
    CATEGORY_MANAGE,
    RECONCILIATION_READ(true, BUSINESS), RECONCILIATION_MATCH(true, BUSINESS),
    RECONCILIATION_APPROVE(false, BUSINESS), RECONCILIATION_REVERSE(false, BUSINESS),
    REPORT_READ(true, BUSINESS), REPORT_EXPORT(true, BUSINESS),
    AUDIT_READ,
    SUPPLIER_READ(true, BUSINESS), SUPPLIER_MANAGE(true, BUSINESS),
    EXPENSE_READ(true, BUSINESS), EXPENSE_CREATE(true, BUSINESS), EXPENSE_APPROVE(false, BUSINESS), EXPENSE_RECORD_PAYMENT(true, BUSINESS),
    BUDGET_READ(true, BUSINESS), BUDGET_MANAGE(true, BUSINESS),
    API_KEY_MANAGE(false, BUSINESS), WEBHOOK_MANAGE(false, BUSINESS),

    /** Declare, edit, exclude and correct operations, and record transfers between one's own accounts (ADR-0025). */
    TRANSACTION_RECORD(false, PERSONAL),
    /** Read declared and estimated balances and the personal overview (income, expenses, transfers). */
    BALANCE_READ(true, PERSONAL),
    /** Declare and withdraw account balances (ADR-0025). */
    BALANCE_DECLARE(false, PERSONAL),
    ;

    fun existsIn(kind: SpaceKind) = kind in spaces
}

/**
 * Organization roles, ordered by [rank] for contextual rules (nobody can grant or manage a role
 * ranked above their own; OWNER is managed by OWNERs only).
 */
enum class Role(val rank: Int, val permissions: Set<Permission>) {
    OWNER(100, Permission.entries.toSet()),
    ADMINISTRATOR(90, Permission.entries.toSet()),
    FINANCE_MANAGER(70, setOf(
        Permission.ORG_READ, Permission.MEMBER_READ, Permission.SOURCE_READ, Permission.SOURCE_MANAGE,
        Permission.IMPORT_READ, Permission.IMPORT_CREATE, Permission.TRANSACTION_READ, Permission.TRANSACTION_ANNOTATE,
        Permission.TRANSACTION_EXPORT, Permission.CATEGORY_MANAGE, Permission.RECONCILIATION_READ,
        Permission.RECONCILIATION_MATCH, Permission.RECONCILIATION_APPROVE, Permission.RECONCILIATION_REVERSE,
        Permission.REPORT_READ, Permission.REPORT_EXPORT,
        Permission.SUPPLIER_READ, Permission.SUPPLIER_MANAGE, Permission.EXPENSE_READ, Permission.EXPENSE_CREATE,
        Permission.EXPENSE_APPROVE, Permission.EXPENSE_RECORD_PAYMENT, Permission.BUDGET_READ, Permission.BUDGET_MANAGE,
    )),
    ACCOUNTANT(50, setOf(
        Permission.ORG_READ, Permission.MEMBER_READ, Permission.SOURCE_READ, Permission.IMPORT_READ, Permission.IMPORT_CREATE,
        Permission.TRANSACTION_READ, Permission.TRANSACTION_ANNOTATE, Permission.TRANSACTION_EXPORT,
        Permission.RECONCILIATION_READ, Permission.RECONCILIATION_MATCH, Permission.REPORT_READ, Permission.REPORT_EXPORT,
        Permission.SUPPLIER_READ, Permission.SUPPLIER_MANAGE, Permission.EXPENSE_READ, Permission.EXPENSE_CREATE,
        Permission.EXPENSE_RECORD_PAYMENT, Permission.BUDGET_READ,
    )),
    OPERATOR(30, setOf(
        Permission.ORG_READ, Permission.SOURCE_READ, Permission.IMPORT_READ, Permission.IMPORT_CREATE,
        Permission.TRANSACTION_READ, Permission.TRANSACTION_ANNOTATE, Permission.RECONCILIATION_READ,
        Permission.SUPPLIER_READ, Permission.EXPENSE_READ, Permission.EXPENSE_CREATE,
    )),
    AUDITOR(20, setOf(
        Permission.ORG_READ, Permission.MEMBER_READ, Permission.SOURCE_READ, Permission.IMPORT_READ,
        Permission.TRANSACTION_READ, Permission.TRANSACTION_EXPORT, Permission.RECONCILIATION_READ,
        Permission.REPORT_READ, Permission.REPORT_EXPORT, Permission.AUDIT_READ,
        Permission.SUPPLIER_READ, Permission.EXPENSE_READ, Permission.BUDGET_READ,
    )),
    VIEWER(10, setOf(
        Permission.ORG_READ, Permission.SOURCE_READ, Permission.TRANSACTION_READ, Permission.RECONCILIATION_READ, Permission.REPORT_READ,
        Permission.SUPPLIER_READ, Permission.EXPENSE_READ, Permission.BUDGET_READ,
    )),
    ;

    fun has(p: Permission) = p in permissions

    /** The permissions this role actually holds in a space of [kind]. */
    fun permissionsIn(kind: SpaceKind): List<Permission> = permissions.filter { it.existsIn(kind) }
}
