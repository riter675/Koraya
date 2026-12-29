# Backend truth (P1 + P3) — what the UI may promise

Guaranteed (tested): sole-owner isolation; imported facts immutable; declared operations editable with per-field history and
optimistic locking (409 on conflict); reversible exclusion with reason; correction of imported rows; transfers between own
accounts (neither income nor expense, same-currency fee shown apart, no invented exchange rate); append-only balance
declarations with withdrawal; estimated balance = declaration + counted flows since; totals per currency only; idempotent
creation (safe retries); account closure erases the personal space.

Added in P3 (tested, see docs/personal/p3-backend.md): definitive, traced cancellation of a declared operation
(If-Match, reason) and of a transfer (both legs at once); transfer replacement in one step; server-side analytics for a
period (`GET /organizations/{id}/personal-analytics`: by category and direction, by account, account x category with
transfer fees apart, by day, by month); `archivedAccountsLeftOut` on balances; a server-side flag (`features.personalSpace`
on `GET /me`) that hides the whole space (404) when off.

**The backend is the only source of financial truth.** The web and mobile clients never add, subtract, convert or
re-aggregate amounts: every total, balance, fee and breakdown on screen is a value the backend returned. An optimistic
preview may show what the person typed as « en cours » and flag dependent figures as updating; it never recomputes them.

## Missing capabilities (do not draw them as working)

| Capability | Why the UI might want it | Status |
|---|---|---|
| Balance history series | balance line chart | does not exist; never derive it client-side: needs a backend endpoint first |
| Personal budgets / goals | goals screens | not in P1 |
| Currency conversion | one total across currencies | refused by design (no invented rate) |
| Bank / mobile-money sync | automatic import | not in P1; CSV import exists |
| Statement balance from imports | "solde du relevé" basis | not in P1 |
| Duplicate detection (declared vs imported) | suggest exclusion | not in P1; user excludes manually |
| Offline queue | save while offline | not in P1; idempotency only makes retries safe |
| Avatar / profile photo | profile header | not in P1; use initials |
| Notification preferences per type | settings | push devices exist; preferences not |
