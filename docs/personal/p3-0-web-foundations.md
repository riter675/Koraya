# KORAYA Personnel — web lot P3.0 (foundations)

Branch `feature/personal-web`, local only. Scope: the shell and the building blocks the next lots (P3.1–P3.7) use.

## What exists

| Piece | Where | Notes |
|---|---|---|
| Server gate | `frontend/src/lib/server/personal.ts`, `app/app/personnel/layout.tsx` | no session → `/login?next=/app/personnel`; flag off (`features.personalSpace` false) → 404; space id resolved server-side, never in the URL (D5) |
| Theme | `features/personal/theme.ts`, `personal.css` | auto / clair / sombre, cookie scoped to `/app/personnel`, tokens `--ps-*` scoped to `[data-space="personal"]` (Entreprise untouched) |
| Shell | `components/personal/PersonalShell.tsx` | mobile: tab bar + central add (56 px), safe areas; ≥ 900 px: 480 px column + 96 px left rail |
| Money | `features/personal/money.ts` | fr-FR, « FCFA », true minus sign; keypad text logic with exact BigInt conversion, capped at the backend maximum |
| Primitives | `components/personal/*` | BottomSheet (modal, focus trap/restore, Escape, scrim, drag > 120 px, detents), Keypad, Carousel (snap, dots, mouse drag > 18 %, no autoplay), AnimatedMoney (650 ms, never on first paint, reduced motion, final value for screen readers), Toast (with « Annuler » action), Skeleton / ErrorBanner / EmptyState, Photo (AVIF/WebP 480/800/1200) |
| Data layer | `features/personal/data.ts` | queries keyed `["personal", spaceId, …]`; writes carry an Idempotency-Key per intent; optimistic preview = the typed operation shown « en cours » + figures flagged « mise à jour »; **no figure is ever computed client-side**; on success every figure of the space is refetched |
| Pages | `app/app/personnel/{,comptes,analyse,profil}` | home reads the backend's estimated balance; profil holds the theme choice; the rest are honest placeholders naming their lot |
| Fictional seed | `frontend/tests/integration/seed-personal.mjs` (`npm run seed:personal`) | localhost only; credentials to stdout only |

## Contract fix

The idempotent creation endpoints (declared operation, transfer, replacement, balance declaration) now declare their
201 body in OpenAPI (they were typed as `string`). Behaviour unchanged; `schema.d.ts` regenerated.

## CSP

`style-src` has no `'unsafe-inline'`: server-rendered `style=""` attributes are dropped. Personnel components therefore
use no inline style (classes in `personal.css`); `csp.test.ts` guards it. Pointer-driven transforms go through the
CSSOM, which the CSP allows.

## Checked

- `npx vitest run` (full front suite), `npx tsc --noEmit`, `npx eslint` on the new code.
- Local dev stack (`fintech-core-*`, V21) + fictional seed, in the browser: login redirect back to `/app/personnel`,
  estimated balance equals the backend's (1 309 500 FCFA for the seed), sheet opens modal / focus inside / Escape
  closes / focus back on the add button, light theme applied and kept across reload, desktop rail + 480 px column,
  no horizontal overflow at 375 px.

## Not verified

- No axe run and no Playwright e2e on Personnel yet (planned with P3.1, when there are real flows).
- Not tested on a real phone (safe areas, iOS Safari), nor with a screen reader.
- The CSP console errors seen in `next dev` also appear on `/login`; they come from Next's dev mode, not from
  Personnel. Not checked against a production build.
- Production (`deploy/single-host`) untouched: the flag stays off there.
