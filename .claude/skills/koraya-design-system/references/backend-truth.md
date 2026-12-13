# Backend truth (P1) — what the UI may promise

Guaranteed (tested): sole-owner isolation; imported facts immutable; declared operations editable with per-field history and
optimistic locking (409 on conflict); reversible exclusion with reason; correction of imported rows; transfers between own
accounts (neither income nor expense, same-currency fee shown apart, no invented exchange rate); append-only balance
declarations with withdrawal; estimated balance = declaration + counted flows since; totals per currency only; idempotent
creation (safe retries); account closure erases the personal space.

## Missing capabilities (do not draw them as working)

| Capability | Why the UI might want it | Status |
|---|---|---|
| Category totals endpoint | analytics by category | client-side aggregation of `GET /transactions` for one month (OK up to a few hundred rows); endpoint to add later |
| Balance history series | balance line chart | does not exist; derive from declarations + transactions client-side, or add an endpoint |
| Personal budgets / goals | goals screens | not in P1 |
| Currency conversion | one total across currencies | refused by design (no invented rate) |
| Bank / mobile-money sync | automatic import | not in P1; CSV import exists |
| Statement balance from imports | "solde du relevé" basis | not in P1 |
| Duplicate detection (declared vs imported) | suggest exclusion | not in P1; user excludes manually |
| Offline queue | save while offline | not in P1; idempotency only makes retries safe |
| Avatar / profile photo | profile header | not in P1; use initials |
| Notification preferences per type | settings | push devices exist; preferences not |
