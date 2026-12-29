# KORAYA Personnel — P3.2 : Accueil, Comptes, Compte

Lot P3.2 of `p3-scope.md`. Web only: no backend, migration or KORAYA Entreprise change.

## What the screens show, and where each figure comes from

Rule (P3 amendment): the backend is the only financial engine. The web formats the values it receives; it never adds,
subtracts, converts or derives a percentage.

| Screen | Figure | Source |
|---|---|---|
| Accueil | estimated balance (main currency) | `GET /balances` → `totals[currency].estimatedBalanceMinor` |
| Accueil | « N compte(s) sans solde déclaré, non compté(s) » | `totals[].accountsWithoutBalance` |
| Accueil | pocket per account | `accounts[].estimatedBalanceMinor` when `basis = DECLARED_PLUS_FLOWS`, otherwise « Déclarer un solde » |
| Accueil | « Vous avez gardé … ce mois-ci » | `GET /personal-overview` (1st of the month → today in Africa/Lome) → `byCurrency[].netMinor` |
| Accueil | Entrées / Dépenses / Frais de virement | `incomeMinor`, `expensesMinor`, `transferFeesMinor` — three lines, never summed into « Sorties et frais » |
| Accueil | « À la une » | `GET /personal-analytics` → `byCategory` (Famille et solidarité, Transport: amount and operations); cash `declaredAsOf` |
| Accueil | Récemment | `GET /transactions?size=8`, 3 shown; transfer legs collapsed with `GET /transfers` |
| Comptes | total per currency | `totals[]`, one card each, never converted |
| Compte | « Déclaré le … / N opération(s) depuis / = estimé » | `declaredBalanceMinor`, `operationsSince`, `flowsSinceMinor`, `estimatedBalanceMinor` |
| Déclarer | « Estimé aujourd'hui » beside « Votre déclaration » | `estimatedBalanceMinor` (shown only for a declaration dated today), typed amount; **no computed gap** |

## Decisions taken while building (to validate)

1. **No « Sorties et frais » total**: the P2 mockup shows expenses + fees as one figure. The backend gives them apart,
   so they are shown apart. Adding them in the browser would be a second engine.
2. **No « Écart » in the declaration sheet**: the mockup computes declared − estimated. Replaced by the two backend/typed
   values side by side, plus a sentence: the estimate restarts from the declaration, a gap is not an invented expense.
3. **Stories without percentages**: « 32 000 FCFA ce mois-ci, 2 envois » rather than « 12 % de vos dépenses ».
   A story appears only when the backend has data for it. The T-Money import story is left out (import UI not in scope).
4. **Overdraft**: a « Solde négatif (découvert) » switch flips the sign; the amount is typed positive. The backend
   already accepts negative declarations. Same form in the arrival and in the account sheet (`declare-form.tsx`).
5. **Undo = withdrawal**: the toast after a declaration offers « Annuler », which calls the backend withdrawal (D1:
   definitive, the declaration stays in history, marked withdrawn). Withdrawing from the history asks for confirmation.
6. **Adding an account** reuses the active source of that type, otherwise creates one. Not idempotent on the backend:
   the button is disabled while saving; a lost answer followed by a retry meets `DUPLICATE_NAME`, shown on the field.
7. **Account page** limited to the 100 latest operations, with a note when there are more (full history: P3.4).
   « Virement » and « Importer » actions are not on the page (P3.3 / not scoped).

## Accessibility and layout fixes found by the tests

- Carousel dots were 8 px buttons with a pseudo-element hit area; axe measures the element (target-size, serious).
  The button is now 24 × 24 with the dot drawn inside.
- Month card used `--ps-kind-bank`, which lightens in dark mode under ivory text (color-contrast, serious). Pinned to the
  forest `#174B3B` in both themes.
- Grid columns widened to the carousel's track (953 px in a 393 px screen, clipped so the page did not overflow).
  `minmax(0, 1fr)` and `min-width: 0`; the e2e overflow check now also looks for blocks wider than the column.
- « Compte introuvable » had no heading: `EmptyState` takes an optional `level`.

## Tests (run on the local docker compose stack, fictional data only)

- `npm run check`: 0 errors (2 pre-existing warnings in eslint/postcss config), Vitest 90/90
  (new: `present.test.ts`, `declare-form.test.tsx`).
- `npm run build` then `npx playwright test`: 27/27, Entreprise suites included.
- `tests/e2e/personal.spec.ts` (7): home against the P2 ledger (248 350; 64 850 / 165 000 / 18 500; net 188 850;
  285 000 / 95 650 / 500) in light and dark at 360, 393, 412 px with axe; Comptes and Compte (calc card 42 000 +
  22 850 = 64 850 as returned); declare 20 000 → estimate 20 000 → « Annuler » → 18 500; overdraft −1 500;
  withdrawal asks first, then 18 500; unknown and malformed ids.
- Registration is rate-limited (5 a minute): the read-only tests share one seeded person and the seed waits for the
  next window once on 429. The limit itself is unchanged.

## Not verified

- Real devices (only Chromium emulation of the three sizes), VoiceOver / TalkBack.
- Contrast measured by axe only, not by hand on every state (e.g. hover).
- The Recompter story's sheet in dark mode at 360 px was not screenshotted by hand.
- ~~Behaviour with more than 200 transfers~~ — addressed in P3.3: a leg whose transfer is not among the latest 200 is
  looked up by id (`useTransfersFor`, see `p3-3-entry.md`).
