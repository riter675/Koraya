# ADR-0011 Expense approval, recorded payments and budgets

**Context.** SMEs need to control spending, but the platform must not execute payments (ADR-0002). The classic
risks are self-approval, paying the same invoice twice, and budgets silently exceeded by concurrent approvals.

**Decision.**
* Lifecycle `DRAFT → SUBMITTED → APPROVED | REJECTED → PAID`, plus `CANCELLED` from draft/submitted. Every transition
  is a compare-and-set on `status` (`UPDATE … WHERE status IN (…)`), so two concurrent transitions cannot both win.
  Only the author edits a draft, with `If-Match`.
* **Four-eyes**: the author cannot approve or reject (`FOUR_EYES_REQUIRED`); a `CHECK (decided_by <> created_by)`
  enforces it in the database too. Denials are audited in an independent transaction so the record survives the
  rollback.
* **PAID only records** a payment made elsewhere (`paidOn`, reference). An imported bank debit can be linked as
  evidence; it must be a debit of exactly the amount in the same currency, and a unique index prevents one debit
  from evidencing two expenses.
* **Budgets** are per category, currency and period (≤ 366 days); an exclusion constraint forbids overlapping active
  budgets. Consumption is computed on read from APPROVED + PAID expenses (no counter that can drift); SUBMITTED is
  shown as committed. Approving an expense that would exceed its budget fails with `BUDGET_EXCEEDED` unless the
  approver sends `acknowledgeBudgetOverrun: true` with a reason; the override is stored on the expense and audited.
  The budget row is locked `FOR UPDATE` during approval, so concurrent approvals are serialized.

**Consequences.** Organizations with a single finance user cannot approve their own expenses: invite a second
approver. Budget reads run two aggregate sub-queries per budget, backed by a partial index; acceptable for the
500-budget list cap, to be measured in Phase 10. Expenses without a category are not budget-controlled.
