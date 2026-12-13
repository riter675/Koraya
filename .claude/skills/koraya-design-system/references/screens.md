# Screens — KORAYA Personnel (P2 inventory)

| # | Screen | Main endpoints | States to design |
|---|---|---|---|
| 1 | Welcome / onboarding (3 pages) | none (static) | reduced motion |
| 2 | Space creation | `POST /me/personal-space` (idempotent), `GET` | creating, already exists (returns it), error |
| 3 | Home | `GET /balances`, `GET /personal-overview`, `GET /transactions?size=5` | loading, no account, no declaration, offline |
| 4 | Accounts | `GET /sources`, `GET /accounts`, `POST /sources` (+account), `GET /balances` | empty |
| 5 | Account detail | `GET /balances`, `GET /transactions?accountId=`, `GET /balance-declarations` | no declaration, no operation |
| 6 | History | `GET /transactions` (filters: account, category, dates, excluded, search) | empty filter result |
| 7 | Operation detail | `GET /transactions/{id}` (changes, corrected_by, transfer) | imported, declared, excluded, correction, transfer leg |
| 8 | Add income / expense | `POST /transactions/declared` (Idempotency-Key) | validation, offline retry |
| 9 | Internal transfer | `POST /transfers`, `POST /transfers/links`, `DELETE /transfers/{id}` | cross-currency (received amount required) |
| 10 | Balance declaration | `POST /accounts/{id}/balance-declarations`, `POST …/withdrawal` | withdraw |
| 11 | Analytics | `GET /personal-overview?from&to` (one call per month), `GET /transactions` for categories | no data, several currencies |
| 12 | Profile & settings | `/auth/sessions`, `/auth/mfa/*`, `/auth/password/change`, `/me/data-export`, `/me/close`, push devices | close-account confirmation |

All organisation-scoped paths are `/api/v1/organizations/{personalSpaceId}/…`.
