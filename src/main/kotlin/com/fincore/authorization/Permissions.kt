package com.fincore.authorization

/**
 * [machineAllowed] = false marks permissions an API key can never carry: administration of members,
 * the organization, keys and webhooks (a leaked key must not be able to entrench itself), and human
 * decisions under the four-eyes rule (approvals, reversals).
 */
enum class Permission(val machineAllowed: Boolean = true) {
    ORG_READ, ORG_UPDATE(false),
    MEMBER_READ, MEMBER_MANAGE(false),
    SOURCE_READ, SOURCE_MANAGE,
    IMPORT_READ, IMPORT_CREATE,
    TRANSACTION_READ, TRANSACTION_ANNOTATE, TRANSACTION_EXPORT,
    CATEGORY_MANAGE,
    RECONCILIATION_READ, RECONCILIATION_MATCH, RECONCILIATION_APPROVE(false), RECONCILIATION_REVERSE(false),
    REPORT_READ, REPORT_EXPORT,
    AUDIT_READ,
    SUPPLIER_READ, SUPPLIER_MANAGE,
    EXPENSE_READ, EXPENSE_CREATE, EXPENSE_APPROVE(false), EXPENSE_RECORD_PAYMENT,
    BUDGET_READ, BUDGET_MANAGE,
    API_KEY_MANAGE(false), WEBHOOK_MANAGE(false),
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
}
