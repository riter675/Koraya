# KORAYA Personnel — P3.3 : Saisir (dépense, entrée, virement)

Lot P3.3 of `p3-scope.md`. Web only: no backend, migration or KORAYA Entreprise change. The « + » of the tab bar
opens « Ajouter une opération » (it was a placeholder since P3.1).

## Behaviour

| Step | What happens | Backend |
|---|---|---|
| Dépense / Entrée | keypad, account (cash by default), category filtered by kind, date (≤ today, Lomé), label | `POST /transactions/declared` with an Idempotency-Key per intent |
| Sign | from the chosen kind (expense negative), never computed from other figures | stored as sent |
| Label left empty | the category name, else « Dépense » / « Entrée » — said under the field before saving | backend requires 1–500 characters |
| After saving | sheet closes, toast repeats the **backend's** amount, figures refetched | — |
| « Annuler » (operation) | definitive, traced cancellation (D1); the row stays, struck through, counting nowhere | `POST /transactions/{id}/cancellation`, `If-Match` = returned version, reason « Annulée juste après la saisie » |
| Virement | De / Vers, sent amount; « Des frais ont été retenus » reveals the received amount; between currencies the received amount is always asked | `POST /transfers` with an Idempotency-Key |
| Summary | De, Vers, Envoyé, Reçu, Frais prévus (same currency only), Date, then « Valider le virement » or « Modifier » | — |
| After a transfer | toast « Virement enregistré · frais {backend feeMinor} » | — |
| « Annuler » (transfer) | cancels the transfer and both legs atomically; the fee leaves with it | `POST /transfers/{id}/cancellation` |

Retries keep the same Idempotency-Key; any edit of amount, account, category, date, label, sign or fee choice takes a
new one. Changing to an account of another currency clears the typed amount (decimals differ).

## The one preview computation, and why it is allowed

« Frais prévus » in the summary is `sent − received` on what the person typed, in one currency. It is a **preview of the
input** (amendment 3 allows optimistic previews), labelled « prévus », and never written anywhere. The fee shown once
saved, and every figure on Accueil and Comptes, is the backend's `feeMinor` / `transferFeesMinor`. Between currencies
nothing is computed: no rate, no fee.

## Known limitation addressed: transfers beyond the latest 200

P3.2 resolved transfer legs from `GET /transfers?limit=200`. A leg of an older transfer lost its other side and fee.
`useTransfersFor(rows)` now looks up by id (`GET /transfers/{id}`) only the transfers that the rows on screen need and
that the list lacks. Checked on the dev backend: 200 with both legs for a known id, 404 for an unknown one.
Remaining cost: one request per missing transfer on screen (at most 100 on an account page, typically none).
As first committed (`a51410f`) a failed lookup was silently ignored; see the correction below.

## Deviations from the mockups (to validate)

- F-Transfer says the fee is « comptée en dépense »; the backend counts it apart (`transferFeesMinor`, never in
  `expensesMinor`). The text says « comptés à part, en frais de virement ».
- F-Add's « modifiable » note: editing arrives with P3.4; the note speaks of cancellation instead.
- « Relier deux opérations déjà présentes » (links) is left to P3.4 with unlink.

## Tests as first committed (`a51410f`; local docker compose stack, fictional data only)

- `npm run check`: 0 errors (2 pre-existing config warnings), Vitest 100/100. New: `parts/AddSheet.test.tsx` (8:
  signs, category filtering, fallback label, idempotency on retry and on edit, cancellation with If-Match and reason,
  transfer without fee / with fee / cross-currency / same account / transfer undo), `transfers-lookup.test.tsx` (2).
- `npm run build` then `npx playwright test`: 31/31, Entreprise suites included.
- `tests/e2e/personal.spec.ts` « saisir (P3.3) » (4, one seeded person, serial, each test undoes its entry):
  - expense −6 500 on cash → Espèces 12 000, Dépenses 102 150 → « Annuler » → 18 500 and 95 650, row marked cancelled;
  - income +10 000 on bank → Banque 175 000, Entrées 295 000 → « Annuler » → back to the ledger;
  - transfer 20 000 / 19 500 Banque → Mobile money: received > sent refused, summary, toast « frais 500 FCFA »,
    Banque 145 000, Mobile money 84 350, Entrées and Dépenses unchanged, Frais 1 000 → « Annuler » → ledger again;
  - Banque → new EUR account 65 600 FCFA / 100,00 €: received required, no fee shown, FCFA total 182 750, EUR total
    « Aucun solde déclaré » (no balance invented), leg « Depuis Banque +100,00 € ».
  - axe (light and dark) on the expense form, the transfer form and the summary; no overflow at 360, 393, 412 px.

## Correction after review (`6eb7590`)

Two findings of the external review of `a51410f`. Frontend only; no backend, business rule or Entreprise change.

### 1. Transfer lookup states (confirmed defect)

**Before:** when `GET /transfers/{id}` (or the latest-200 list) failed, `useTransfersFor` dropped the error. The leg read
« Virement entre vos comptes » with no other side and no fee, and nothing said anything was missing.

**Now:** `useTransfersFor(rows)` returns a `TransferLookup`:
- `detail(id)`: `ready` (with the transfer), `loading` or `failed`, for every transfer on screen;
- `failedIds`, `error` (the first one, for its trace reference), `loading`, `known` (for collapsing legs);
- `retry()`: fetches the latest-200 list again if it failed, otherwise only the failed transfers.

A failure is reported once the app's query client has given up (a 5xx is retried twice). While a retry runs, the
transfer is `loading` again. If the list fails, every transfer on screen is `failed`.

On screen (`OperationRow`, new `TransferDetailsNotice`, used by Accueil › Récemment and the account page):
- a leg reads « Virement · chargement des détails… » or « Virement · détails indisponibles (autre compte, frais) »; its
  own amount, which comes from `/transactions`, is still shown;
- a notice (`role="alert"`) counts the failed transfers among the rows actually shown, says the amounts shown stay
  right, and offers « Réessayer ». `ErrorBanner` was not reused: its text (« Rien n'a été enregistré ») is for failed
  saves, not reads.

### 2. Safe amount conversion and the entry limit

- `money.ts` exports `MAX_ENTRY_MINOR` (10^15 minor units, **inclusive**; before, `>= 10^15` was refused),
  `withinEntryLimit` and `toApiMinor`.
- `toApiMinor(bigint)` is now the only path from a typed amount to the number sent. It throws (RangeError/TypeError)
  instead of rounding when the value is outside the limit or not exactly representable.
- Used for the balance declaration, the expense or income, and both transfer amounts. Save buttons stay disabled outside
  the limit. If a conversion is still refused, nothing is sent and the add sheet says « Ce montant dépasse la limite de
  saisie : rien n'a été envoyé ».
- **The backend's limit is 10^18, not 10^15** (`DeclaredTransactionService.MAX_AMOUNT`). The review asked to align on
  10^15 as the backend limit; that premise was wrong. The web keeps 10^15 on purpose, below `Number.MAX_SAFE_INTEGER`
  (≈ 9.007 × 10^15). Aligning on 10^18 would make amounts inexact in JavaScript; lowering the backend would change a
  business rule. The old comment that called 10^15 « the backend's MAX_AMOUNT » is corrected.

### Tests run for the correction

- `npm run check`: 0 errors (2 pre-existing config warnings), **Vitest 115/115** (100 before). New or rewritten:
  - `transfers-lookup.test.tsx` (10, was 2): list still loading; one transfer still loading by id; one request
    failing; partial failure among several older transfers (one request per transfer, however many legs); successful
    retry that refetches only what failed; the list itself failing then retried; no extra call when all are listed;
    the row's three captions; the notice counting only shown rows and calling retry; no notice when nothing shown failed.
  - `money.test.ts` (+5): limit below `MAX_SAFE_INTEGER`; keypad reaches exactly 10^15 and refuses one more digit, in
    FCFA and in cents; `withinEntryLimit` inclusive on both signs; `toApiMinor` exact up to the limit, refuses
    10^15 + 1, 2^53 + 1 (which `Number()` would round to 2^53), 10^18 and a non-bigint.
  - `parts/AddSheet.test.tsx` (+1): 10^15 typed in the form is sent as exactly 1 000 000 000 000 000.
  - `declare-form.test.tsx` (+1): an overdraft of −10^15 is sent exactly.
- `npm run build` then `npx playwright test`: **32/32**, Entreprise suites included. New e2e test: with the
  latest-200 list replaced by an empty one and by-id lookups answering 503 (`page.route`, reads only), the account page
  shows the notice and the failed leg (+49 500 FCFA still shown, no « Depuis Banque »); axe passes; « Réessayer »
  brings back « Depuis Banque » and « 500 FCFA de frais », and the notice goes away.

### Limits of the correction

- The « Ce montant dépasse la limite de saisie » message is defence in depth: the keypad cannot produce such an amount,
  and no UI test reaches it (only `toApiMinor` itself is tested). In the balance declaration the same refusal would
  show the generic error banner; it is equally unreachable from the keypad.
- When a transfer's details failed, its two legs are not collapsed on Accueil › Récemment: both may appear, each marked
  « détails indisponibles ».
- Amounts the backend returns above 2^53 (possible up to 10^18, for instance by import) are read inexactly by the
  browser's JSON parser. This is a limit of the P1 contract (amounts as JSON numbers), not fixed here; it needs amounts
  as strings end to end, a contract decision.
- The 503 behaviour was simulated by request interception; a real backend outage was not tested.

## Not verified

- Real devices, VoiceOver and TalkBack, real keyboards on phones (only Chromium emulation). Not sufficient proof of
  mobile accessibility or device compatibility.
- Native `<select>` and `<input type="date">` rendering on iOS Safari and Android Chrome.
- A double tap faster than React's re-render on a slow phone: the button is disabled while saving and the key is
  reused, so the backend records once, but this was tested by unit test, not on a device.
- A transfer list beyond 200 in a real browser (the id lookup is covered by unit tests and one manual call).
