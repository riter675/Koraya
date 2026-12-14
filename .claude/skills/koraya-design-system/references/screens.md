# Screens — KORAYA Personnel (P2 inventory)

| # | Screen | Main endpoints | States to design |
|---|---|---|---|
| 1 | Arrival (P3.1): welcome, privacy, account choice, ready (cube), optional declarations | `POST /me/personal-space` (idempotent), `GET`+`POST /sources`, `/accounts` (resumable: re-read then create what is missing), `POST …/balance-declarations` (Idempotency-Key) | reduced motion; shown by the layout while there is no space or no active account |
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

## Platforms (iOS / Android)

| Topic | iOS | Android |
|---|---|---|
| Navigation | bottom tab bar, 5 slots with central +; edge-swipe back | Material 3 navigation bar, same order; system back (predictive from 14) |
| Safe areas | 34 pt home indicator under the tab bar | edge-to-edge, dynamic WindowInsets |
| Sheets | native detents (medium, large), visible grabber | Material bottom sheet, grabber, back closes |
| Targets | 44 × 44 pt | 48 × 48 dp |
| Text scaling | Dynamic Type up to 200 %: amounts wrap, never truncate | font scale up to 200 %, same rule |
| Numbers | fr-FR narrow no-break space for thousands, « FCFA » after | same; tabular figures |
| Offline | banner, read-only, nothing saved without network | same; no offline queue until the backend offers one |

Layouts never depend on a fixed height; minimum width 360 dp.
