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

## Deviations from the mockups (to validate)

- F-Transfer says the fee is « comptée en dépense »; the backend counts it apart (`transferFeesMinor`, never in
  `expensesMinor`). The text says « comptés à part, en frais de virement ».
- F-Add's « modifiable » note: editing arrives with P3.4; the note speaks of cancellation instead.
- « Relier deux opérations déjà présentes » (links) is left to P3.4 with unlink.

## Tests (local docker compose stack, fictional data only)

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

## Not verified

- Real devices, VoiceOver and TalkBack, real keyboards on phones (only Chromium emulation). Not sufficient proof of
  mobile accessibility or device compatibility.
- Native `<select>` and `<input type="date">` rendering on iOS Safari and Android Chrome.
- A double tap faster than React's re-render on a slow phone: the button is disabled while saving and the key is
  reused, so the backend records once, but this was tested by unit test, not on a device.
- A transfer list beyond 200 in a real browser (the id lookup is covered by unit tests and one manual call).
