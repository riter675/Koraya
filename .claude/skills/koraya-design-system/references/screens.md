# Screens — KORAYA Personnel (P2 inventory)

| # | Screen | Main endpoints | States to design |
|---|---|---|---|
| 1 | Arrival (P3.1): welcome, privacy, account choice, ready (cube), optional declarations | `POST /me/personal-space` (idempotent), `GET`+`POST /sources`, `/accounts` (resumable: re-read then create what is missing), `POST …/balance-declarations` (Idempotency-Key) | reduced motion; shown by the layout while there is no space or no active account |
| 2 | Space creation | `POST /me/personal-space` (idempotent), `GET` | creating, already exists (returns it), error |
| 3 | Home (P3.2) | `GET /balances`, `GET /personal-overview` (1st of month → today, Lomé), `GET /personal-analytics` (stories), `GET /transactions?size=8`, `GET /transfers` | loading, no declaration (« aucun solde » counted out), other currencies apart, no story, no operation; transfer legs collapsed to one line |
| 4 | Accounts (P3.2) | `GET /balances`; add: `GET /sources`, `POST /sources` only when no active source of that type, `POST /accounts` | empty, archived left out, DUPLICATE_NAME on the name field |
| 5 | Account detail (P3.2) `/comptes/[accountId]` | `GET /balances`, `GET /transactions?accountId=&size=100`, `GET /balance-declarations?accountId=`, `GET /transfers` | malformed / unknown / archived id → « Compte introuvable » (h1), basis NONE, excluded and cancelled rows marked, more than 100 rows |
| 6 | History | `GET /transactions` (filters: account, category, dates, excluded, search) | empty filter result |
| 7 | Operation detail | `GET /transactions/{id}` (changes, corrected_by, transfer) | imported, declared, excluded, correction, transfer leg |
| 8 | Add income / expense (P3.3, « + » sheet) | `POST /transactions/declared` (Idempotency-Key per intent), `GET /categories` (filtered by kind), toast « Annuler » = `POST …/transactions/{id}/cancellation` (If-Match, reason « Annulée juste après la saisie ») | categories failed to load (save without), retry keeps the key, invalid date, account change resets the amount |
| 9 | Internal transfer (P3.3) | `POST /transfers` (Idempotency-Key), summary before validating, toast « Annuler » = `POST /transfers/{id}/cancellation`; links and unlink in P3.4 | same account refused, received > sent refused (same currency), cross-currency: received required, no fee and no rate shown; fewer than two accounts |
| 10 | Balance declaration (P3.2, shared form) | `POST …/balance-declarations` (Idempotency-Key per intent), `POST …/withdrawal` | overdraft switch (negative), backend estimate beside the typed value (no computed gap), toast « Annuler » = withdrawal, withdrawal confirmed first (definitive) |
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
