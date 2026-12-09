# ADR-0007 Four-eyes rule in reconciliation

**Context.** A manual match between a statement line and a book record whose amounts differ hides money: the
difference is accepted as explained. That is a classic fraud and error vector.

**Decision.** Manual matches with equal amounts may be confirmed by their creator. Manual matches with an amount
difference are created as `PROPOSED` and must be approved by another member holding `RECONCILIATION_APPROVE`
(`FOUR_EYES_REQUIRED` otherwise). Automatic matching only auto-confirms level `EXACT` matches that are unambiguous
(one candidate on each side) and within 30 days; `STRONG` and `APPROXIMATE` produce proposals only. Reversal of a
confirmed match requires a written reason and is audited.

**Consequences.** Small teams with a single finance user cannot confirm amount differences alone; this is intended.
The database guarantees at most one `CONFIRMED` match per transaction (partial unique indexes), so concurrent approvals
cannot double-reconcile a line.
