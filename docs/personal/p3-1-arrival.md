# KORAYA Personnel — web lot P3.1 (arrival)

Branch `feature/personal-web`, local only. No backend change.

## The flow

1. **Bienvenue**: welcome photo, « Akwaba. », « Commencer ».
2. **À vous seul**: what the space is and who never sees it.
3. **Vos comptes**: cash, mobile money and bank ticked by default, « Autre devise » (EUR, USD, GHS, NGN, XAF) optional,
   main currency (XOF by default). « Ouvrir mon espace » opens the space and creates one source + one account per module.
4. **Prêt**: the cube assembles (brand geometry, 620 ms × 3, 90 ms stagger; a 120 ms fade under reduced motion), then
   « Déclarer mes soldes » (one keypad screen per account, any of them can be skipped) or « Plus tard ».

The server layout shows this flow on **every** Personnel URL while there is no space or no active account, and hides
the navigation. Once accounts exist, the person lands on the home, from the top.

## Integrity and safety

| Risk | How it is handled |
|---|---|
| Double tap, two tabs, retry after a network error | Opening is idempotent on the backend. Sources and accounts have no Idempotency-Key, so the flow is **resumable**: it re-reads accounts and sources, creates only what is missing and reuses a source left without account. Source names are unique per space on the backend (`DUPLICATE_NAME`), so a module cannot be created twice. |
| Arrival interrupted after the space was opened | The layout sees « space, but no active account » and reopens the flow at the account choice, with the space's currency shown read-only. |
| Declaration sent twice | One Idempotency-Key per intent, kept across retries; a new key as soon as the amount or date changes. |
| Figures | Nothing is computed client-side. The amount sent is the exact conversion of what was typed (BigInt, currency decimals); the toast repeats the value the backend recorded. |
| Declaration date | Today in Lomé by default (the backend's zone), never later than today; the backend counts operations dated strictly after the declaration (« au soir du »). |

## Fictional seed aligned with the P2 ledger

`npm run seed:personal` now reproduces `p2-mockups/ledger.py` (imports, categories, an excluded duplicate, two transfers,
one with a 500 fee) and **fails unless the backend returns the ledger's figures**: 64 850 / 165 000 / 18 500,
total 248 350, income 285 000, expenses 95 650, fees 500, net + 188 850.
One deliberate difference: the mockups date two declarations « 1 déc. » yet count operations of 1 December; the backend
counts only operations dated after the declaration, so the seed declares on the evening of 30 November. Same totals.
`--arrival` creates a verified person with no space, to walk through the arrival.

## Checked

- `npm run check`: lint (0 errors), typecheck, Vitest **81/81** (new: plan and resumption, the arrival screen with
  retries, idempotency keys, errors, « Plus tard »).
- `npm run build` then `npx playwright test` (production build, local backend, fictional data):
  - Personnel 3/3: full arrival with axe on each of the 5 steps, focus on each new step title, no horizontal overflow at
    360 / 393 / 412 px, landing on the home with the backend's 18 500 FCFA; resumption after an interrupted arrival; the
    P2 ledger home at 248 350 FCFA in light and dark at the three phone sizes, axe clean; **no CSP violation or uncaught
    error in the console** (the errors seen earlier come from `next dev` only).
  - Entreprise: the 20 existing tests pass (no regression).
- In the browser (dev stack): four modules including EUR; 12,50 € recorded as 1 250 minor units; totals kept per currency.

Found and fixed on the way: checkbox names (announced « on »), the « 000 » key named « Trois zéros » (WCAG 2.5.3,
caught by axe), the tab bar's room kept when navigation is hidden, landing on the URL the arrival was shown on.

## Not verified

- Not tried on a real phone (safe areas, iOS Safari date picker) nor with a screen reader.
- A negative declared balance (overdraft) cannot be typed: the keypad has no minus sign. To decide with P3.2.
- The flag-off path is covered by the backend tests (`PersonalFeatureOffIT`), not by an e2e test (it needs a backend
  restarted with the flag off).
- Production (`deploy/single-host`) untouched: the flag stays off there.
