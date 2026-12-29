# KORAYA Personnel — P1 data model and business rules

Status: **developed and tested** on branch `feature/personal-foundations` (local). Not merged, not deployed.
Decisions: [ADR-0024](../architecture/adr/0024-personal-space.md) (personal space), [ADR-0025](../architecture/adr/0025-declared-facts.md) (declared facts).
Migration: `V19__personal_space.sql` (additive; every existing row keeps its meaning).

## 1. Space and isolation

| Element | Rule | Where it is enforced |
|---|---|---|
| `organization.kind` | `BUSINESS` (default, every existing row) or `PERSONAL`; never changes | CHECK + trigger `organization_kind_immutable` |
| One space per person | at most one `PERSONAL` row per `created_by` | unique index `organization_one_personal_space_uq`; `POST /me/personal-space` is idempotent (`ON CONFLICT DO NOTHING`) |
| Sole member | only the creator, only as `OWNER` | trigger `organization_member_personal_guard` (insert and update) |
| Business features | invitations, API keys, webhooks, suppliers, expenses, budgets, reconciliation runs/matches/exceptions are refused | trigger `*_business_only` on each table; `Permission.spaces` + `AccessGuard` (403 `NOT_AVAILABLE_FOR_SPACE_KIND`) |
| Personal features in a company | declared operations, exclusion, corrections, transfers, balance declarations are refused | same permission rule; triggers on `financial_transaction`, `transfer`, `balance_declaration` |
| Access by anyone else | 404 (existence not disclosed) | `AccessGuard` (membership) + row-level security `tenant_isolation` on every table, including the two new ones |
| Listing | `GET /organizations` lists business organizations only; the space is reached through `/me/personal-space` | `OrganizationService.listMine` |
| Account closure | the space is erased (accounts, operations, imports, declarations, transfers, categories); closure is never blocked by it | `purge_personal_space(uuid)`: SECURITY DEFINER, executable by `fincore_system` only, refuses non-personal spaces; immutability triggers accept deletes only from the schema owner while the purge marker names that space |

Permissions by space kind:
- **Both kinds:** ORG_READ, SOURCE_*, IMPORT_*, TRANSACTION_READ/ANNOTATE/EXPORT, CATEGORY_MANAGE, AUDIT_READ.
- **Personal only:** TRANSACTION_RECORD, BALANCE_READ, BALANCE_DECLARE.
- **Business only:** everything else.

## 2. Operations (`financial_transaction`)

| Column (new) | Meaning |
|---|---|
| `origin` | `IMPORT` (file line) or `MANUAL` (declared by the owner). CHECK: an import has `import_job_id` and `source_row_number` and no `recorded_by`; a declaration is the opposite |
| `recorded_by` | author of a declaration |
| `excluded_at`, `exclusion_reason` | the row counts in no total; reason mandatory; reversible |
| `corrects_transaction_id` | a declaration that replaces an imported row (same space; at most one active per row) |

Immutability (trigger `financial_transaction_guard`, replaced):
- **Any origin.** Identity never changes: space, account, currency, origin, import job, line, fingerprint, original data, author, corrected row. No row is ever deleted, except by the purge.
- **IMPORT.** Facts frozen as before. Only annotations (category, reference, comments) and the exclusion change.
- **MANUAL.** Date, value date, amount, description and type can change. The service writes one `transaction_change` row per field (old value, new value, author, reason), in the same transaction, under optimistic locking (`If-Match`). The first declaration stays in `original_data`.
- **Transfer legs.** A leg cannot be excluded or change direction while linked.
- **Account currency.** Every new row carries its account's currency (composite FK, `NOT VALID` for history).

## 3. Transfers (`transfer`)

- **Shape.** One debit (`outgoing`) and one credit (`incoming`), on two different accounts of the same personal space, neither excluded. Each operation is a leg of at most one transfer (two unique indexes); trigger `transfer_shape`.
- **Creation.**
  - Declared in one step: two `MANUAL` legs typed `TRANSFER`. This path supports `Idempotency-Key`.
  - Linked after the fact: two existing operations, imported or declared. Both rows are locked in a stable order.
- **Same currency.** What arrives is less than or equal to what left. The difference is a **fee**, counted as an expense and shown apart.
- **Different currencies.** The received amount is required. No rate is invented and no fee is computed.
- **Unlink.** Deletes the link only. Both operations stay and count again as ordinary income and expense.

## 4. Balances (`balance_declaration`)

- **Declaration.** "Account X held B at the end of day D", by the owner, in the account's currency (composite FK).
- **Append-only.** A wrong declaration is withdrawn once, never edited or deleted (trigger `balance_declaration_append_only`).
- **Estimated balance.** Latest active declaration plus the counted operations booked **after** D. Basis `DECLARED_PLUS_FLOWS`.
- **No declaration.** Basis `NONE`: no balance at all, only the flows.
- **Totals.** Per currency only, with the number of accounts that have no balance. Label: `ESTIMATED_FROM_DECLARATIONS_NOT_A_VERIFIED_BALANCE`.

## 5. Overview (`GET /organizations/{id}/personal-overview`)

Per currency, over a period of booking dates (default: the current month; at most 5 years):
- **Income and expenses:** counted operations, without excluded rows and without transfer legs.
- **Transfer fees:** same-currency transfers whose outgoing leg falls in the period.
- **Net:** income − expenses − fees.
- **Also shown:** the number of excluded rows and the last completed import.

Every sum is computed as NUMERIC and converted exactly. A sum out of range answers `AGGREGATE_OVERFLOW`; nothing is rounded. A declared amount is limited to ±10^15 minor units.

## 6. API (all audited; see `AuditCoverageIT`)

| Method | Path | Notes |
|---|---|---|
| POST / GET | `/me/personal-space` | 201 then 200 (idempotent) / 404 `PERSONAL_SPACE_NOT_FOUND` |
| POST | `/organizations/{id}/transactions/declared` | `Idempotency-Key` |
| PATCH | `/organizations/{id}/transactions/{tx}/declared` | `If-Match`; `IMPORTED_IS_IMMUTABLE` on imported rows |
| PUT / DELETE | `/organizations/{id}/transactions/{tx}/exclusion` | `If-Match`; reason 3–500 characters to exclude; `HAS_ACTIVE_CORRECTION`, `CORRECTED_ROW_INCLUDED`, `TRANSFER_LEG` |
| POST | `/organizations/{id}/transactions/{tx}/corrections` | `If-Match` of the imported row |
| POST / GET | `/organizations/{id}/transfers` | `Idempotency-Key` |
| POST | `/organizations/{id}/transfers/links` | `ALREADY_LINKED`, `TRANSFER_DIRECTION`, `TRANSFER_AMOUNT_MISMATCH` |
| DELETE | `/organizations/{id}/transfers/{transfer}` | unlink |
| POST | `/organizations/{id}/accounts/{acc}/balance-declarations` | |
| GET | `/organizations/{id}/balance-declarations` | `?accountId=` |
| POST | `/organizations/{id}/balance-declarations/{d}/withdrawal` | `ALREADY_WITHDRAWN` |
| GET | `/organizations/{id}/balances`, `/organizations/{id}/personal-overview` | |

Changes to shared endpoints (backward compatible):
- `TransactionView`:
  - `importJobId` and `sourceRowNumber` become nullable (always set for imports);
  - new fields `origin`, `excluded`, `exclusionReason`, `correctsTransactionId`, `correctedByTransactionId`, `transferId`.
- `GET /transactions` accepts `excluded`.
- `/transactions/summary` never counts excluded rows. Companies have none, so their figures are unchanged.
- The CSV export gains two trailing columns, `origin` and `excluded`.
- `OrganizationView` gains `kind`; `myPermissions` lists only the permissions that exist in that kind of space.
- The data export gains `personalSpace`.
- Source type `CASH` is added.

## 7. Known limits (deliberate in P1)

- **No imported statement balance.** Imports do not read a statement balance yet, so there is no third balance basis.
- **No personal budgets.** They return with consumption based on categorized operations.
- **No currency conversion.** Totals stay per currency.
- **Unlinking a transfer declared in one step** leaves its two declared legs as ordinary operations. The owner excludes them if they were only a transfer.
- **The purge function** is executable by the system role only. Since V20 it also refuses unless the owner's account is already CLOSED, so only account closure can trigger it. Rollback: `deploy/rollback/R20-R19__personal_space.sql` (refuses while personal data exists).
