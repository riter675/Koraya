package com.fincore.authorization

enum class Permission {
    ORG_READ, ORG_UPDATE,
    MEMBER_READ, MEMBER_MANAGE,
    SOURCE_READ, SOURCE_MANAGE,
    IMPORT_READ, IMPORT_CREATE,
    TRANSACTION_READ, TRANSACTION_ANNOTATE, TRANSACTION_EXPORT,
    CATEGORY_MANAGE,
    RECONCILIATION_READ, RECONCILIATION_MATCH, RECONCILIATION_APPROVE, RECONCILIATION_REVERSE,
    REPORT_READ,
    AUDIT_READ,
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
        Permission.REPORT_READ,
    )),
    ACCOUNTANT(50, setOf(
        Permission.ORG_READ, Permission.MEMBER_READ, Permission.SOURCE_READ, Permission.IMPORT_READ, Permission.IMPORT_CREATE,
        Permission.TRANSACTION_READ, Permission.TRANSACTION_ANNOTATE, Permission.TRANSACTION_EXPORT,
        Permission.RECONCILIATION_READ, Permission.RECONCILIATION_MATCH, Permission.REPORT_READ,
    )),
    OPERATOR(30, setOf(
        Permission.ORG_READ, Permission.SOURCE_READ, Permission.IMPORT_READ, Permission.IMPORT_CREATE,
        Permission.TRANSACTION_READ, Permission.TRANSACTION_ANNOTATE, Permission.RECONCILIATION_READ,
    )),
    AUDITOR(20, setOf(
        Permission.ORG_READ, Permission.MEMBER_READ, Permission.SOURCE_READ, Permission.IMPORT_READ,
        Permission.TRANSACTION_READ, Permission.TRANSACTION_EXPORT, Permission.RECONCILIATION_READ,
        Permission.REPORT_READ, Permission.AUDIT_READ,
    )),
    VIEWER(10, setOf(
        Permission.ORG_READ, Permission.SOURCE_READ, Permission.TRANSACTION_READ, Permission.RECONCILIATION_READ, Permission.REPORT_READ,
    )),
    ;

    fun has(p: Permission) = p in permissions
}
