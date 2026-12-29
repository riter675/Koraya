---
name: koraya-design-system
description: KORAYA visual and interaction standards — official cube logo, palette, typography, components, motion, illustration and mobile rules for KORAYA Personnel and KORAYA Entreprise. Use before designing, building or reviewing any KORAYA screen, component, mockup, illustration or animation (web Next.js or Expo/React Native), and when checking a UI against the brand. French triggers - maquette KORAYA, écran, composant, design system KORAYA, charte, cube, espace personnel, animation.
---

# KORAYA design system

Two products, one brand. **Entreprise** reads like a well-kept ledger (ivory, hairlines, serif titles, desktop first).
**Personnel** is the same brand lived in the hand: modules, gestures, a figure that always says where it comes from.
Never let one leak into the other's tone, and never let either drift from the official assets.

## Before you design or code

1. Read the sources of truth, not memory:
   - Cube geometry and palettes: `frontend/src/components/brand/cube-geometry.ts` (never redraw by hand; static SVGs in `frontend/public/brand`).
   - Enterprise tokens: `frontend/src/app/globals.css` and `docs/frontend/DESIGN_SYSTEM.md`.
   - Personnel tokens and rules: `references/tokens.md` (this skill).
   - What the backend really offers: `docs/personal/p1-data-model.md`, `docs/api/openapi.yaml`.
2. Name the product (Entreprise or Personnel) and the theme (light or dark). Personnel defaults to the device theme.
3. List the backend capability behind every element. No endpoint, no element: write it in the "missing capabilities" list instead (`references/backend-truth.md`).

## The rules that matter most

**Brand**
- The cube is a signature, not a mascot: app icon, splash, onboarding, space switcher, empty states, the confirmation of a first account. Never as a bullet, a loader on every screen, or with eyes/limbs.
- One module of the cube (the champagne top) may be lifted as the "account module" glyph. It never replaces the logo.
- Wordmark: Archivo 700, tracking 0.22em. Do not set it in another face or colour it gold on light.

**Colour** (full table and measured ratios: `references/tokens.md`)
- Champagne `#C7A46A` is text or icon colour on dark only. On light use `gold-ink #7D5F2C` or forest.
- Primary action: forest `#174B3B` on light, champagne `#C7A46A` (navy text) on dark.
- Latérite (clay) is the one expressive colour, for illustration and storytelling moments, never for amounts or status.
- Money in: income green with a "+" sign. Money out: ink colour with "−". Red only for errors.
- Never add amounts in different currencies. Show one figure per currency.

**Type**
- Archivo for everything, tabular figures always; display figures at width 112%.
- Newsreader italic for one human sentence per screen at most (a greeting, an onboarding line).
- Scale (px): 13 · 15 · 17 · 20 · 28 · 40 · 52. Never more than 3 sizes in one block.

**Direction** — « Récit modulaire » (validated by the project owner on 2026-12-13, Latérite included): B's editorial voice and photography, C's structure
(filters, calendar, checklist onboarding), A's premium objects (pocket carousel, stacked wallet, calc card).
One dominant coloured block per screen; accounts carry their colour. Every figure in mockups comes from one ledger
(`docs/personal/p2-mockups/ledger.py`).

**Composition**
- One primary action per screen, reachable by the thumb (lower third).
- Prefer rows and rules over cards. A card exists only when it is touchable or holds one entity (an account).
- Radius 14 (controls), 22 (account modules, sheets 28 at top). No pill everywhere.
- No gradients for decoration. No glass. No stock 3D. No decorative chart without data.

**Truth in figures**
- A balance is "estimé": last declaration + counted operations since. Without declaration: no balance, only flows.
- Imported operations are immutable: offer "Corriger" or "Exclure (motif)", never "Modifier".
- Declared operations are editable and show their history.
- A transfer between own accounts is neither income nor expense; same-currency fees show apart.

**Motion** (`references/motion.md`)
- Main curve `cubic-bezier(.2,.8,.2,1)`; sheets and cube spring have their own (see reference). Durations 120–650 ms.
- Motion explains a change of state or place. No continuous movement on a screen that holds money.
- `prefers-reduced-motion` / `AccessibilityInfo.isReduceMotionEnabled`: replace movement by a 120 ms fade.
- Never delay a financial action behind an animation: the confirmation is shown at once, the flourish runs after.

**Mobile**
- Touch targets ≥ 44 × 44 (48 on Android). Bottom navigation, 4 destinations + central add.
- Safe areas respected; sheets avoid the keyboard; numeric input uses the in-app keypad or `inputmode="decimal"`.
- Budget: first screen interactive < 2.5 s on a modest Android over 3G; animations on transform/opacity only.

## Workflow

1. Pick the screen from `references/screens.md` (inventory, states, endpoints).
2. Compose with the components in `references/components.md`; reuse before inventing.
3. Write real French copy with fictional data (`Ama`, FCFA amounts). Never lorem ipsum.
4. Design every state: loading (skeleton of the real shape), empty, error, offline, success.
5. Run the checklist below. Fix, then present.

## Review checklist (run before presenting)

- [ ] Logo from `cube-geometry.ts`, unchanged; cube used at most once per screen.
- [ ] Contrast ≥ 4.5:1 for text, 3:1 for icons and boundaries (measure; `references/tokens.md` lists passing pairs).
- [ ] No colour-only meaning: signs, labels or icons carry it too.
- [ ] Every figure says its nature (estimé, déclaré, importé) and its currency.
- [ ] Every element maps to an endpoint, or is listed as a missing capability.
- [ ] Light and dark both designed for screens with money.
- [ ] Reduced-motion behaviour specified for every animation.
- [ ] No generic pattern left: count cards, gradients, icons in circles. Carousels only where specified (pockets, « À la une », sources, account pager).
- [ ] Every amount reconciles with the others on screen and across screens (same ledger, P1 rules).
- [ ] Checked at 360 × 780, 393 × 852 and 412 × 915; iOS and Android differences listed (`references/screens.md`).

## References

- `references/tokens.md` — colour, type, spacing, radius, elevation tokens for light and dark, with ratios.
- `references/components.md` — component inventory and anatomy (account module, operation row, sheet, keypad, chart, badges…).
- `references/motion.md` — every transition, its trigger, duration, curve and reduced-motion fallback.
- `references/illustration.md` — illustration and photography rules, the figure style, where each is allowed.
- `references/screens.md` — screen inventory, states and the endpoint behind each screen.
- `references/backend-truth.md` — what the P1 backend guarantees, and the capabilities that do not exist yet.
