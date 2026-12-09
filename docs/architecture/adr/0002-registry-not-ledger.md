# ADR-0002 Registry, not ledger

**Context.** The spec covers financial *operations* management for SMEs. Holding, moving or settling funds in
UEMOA requires BCEAO licensing (payment institution / e-money issuer) that this product does not have.

**Decision.** `financial_transaction` stores facts *imported* from statements and files. The platform never
initiates payments, never holds balances, and never presents a computed figure as an authoritative balance. Summary
endpoints carry `nature: IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE`. Expense "payment" (Phase 6) will only *record* that
a payment happened elsewhere.

**Consequences.** No double-entry engine is required. Imported facts (date, amount, currency, description, external
reference) are immutable (DB trigger); only annotations (category, internal reference, comments) change, and each
change is recorded in `transaction_change`. Corrections are made by re-importing or annotating, not by editing facts.
