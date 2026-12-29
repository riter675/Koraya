# Tokens — KORAYA Personnel

Official palette first (navy, deep, forest, champagne, ivory, sand). Derived steps exist only where contrast needs them.
Ratios are WCAG 2.x, measured (2026-12-13). Entreprise tokens stay in `frontend/src/app/globals.css`.

## Colour roles

| Role | Light ("Ivoire") | Dark ("Nuit") | Notes |
|---|---|---|---|
| `ground` | #F6F1E7 | #0B1720 | screen background |
| `surface` | #FFFDF8 | #142B37 | account modules, sheets, grouped rows |
| `raised` | #EFE8DA | #1D3A48 | pressed state, keypad, segmented track |
| `rule` | #E2D8C6 | #22404E | hairlines between rows (decorative) |
| `boundary` | #857A68 | #3A5562 | input borders (3:1 non-text) |
| `ink` | #0B1720 (16.1 / 17.8) | #F1EBDD (15.3 / 12.4) | text, amounts out |
| `muted` | #5E686E (5.1 / 5.6) | #A9B4B8 (8.6 / 6.9) | secondary text |
| `action` | #174B3B forest (8.9), text white 10.0 | #C7A46A champagne (7.7), text navy 7.7 | one primary action |
| `accent-text` | #7D5F2C gold-ink (5.3) | #C7A46A (7.7) | small brand text |
| `income` | #1E7751 (4.9 / 5.4) | #8FD1AE (10.3 / 8.3) | always with "+" |
| `danger` | #AF4743 (4.9 / 5.4) | #F0A39C (9.0 / 7.3) | errors only, always with icon |
| `story` (Latérite) | #C2683F fill · #9A4A2E text (5.5) | #E08A64 (6.9 / 5.6) | illustration, onboarding, insights; never amounts |

Account kinds (module glyph tops, decorative): cash `#D9CBB5` sand · mobile money `#C7A46A` champagne · bank `#5E9C84`
forest light (dark) / `#174B3B` (light) · other currency `#8E9A93`.

Account cards (Récit modulaire, light): mobile money champagne bg + navy text (7.7) · bank forest bg + ivory `#F1EBDD`
(muted `#A9C9BC`, 5.6) · cash sand bg + navy · EUR navy bg + ivory. Story card: Latérite profonde `#9A4A2E` bg + ivory (5.5).
Rule « un bloc dominant par écran »: each screen gets one strong coloured block; the rest stays ivory.

Chart series: single series uses `action`; in/out pairs reuse Entreprise `chart-in #1A73A8` / `chart-out #A2487F` on light,
`#7CB8DE` / `#D98BB9` on dark (re-validate with the dataviz validator before shipping any new pair).

## Type

Archivo (variable: wdth 62–125, wght 400–800), `font-variant-numeric: tabular-nums` everywhere.
Newsreader italic 400–500 for one human sentence.

| Token | Size / line | Weight | Use |
|---|---|---|---|
| `display` | 52 / 1.0, wdth 112, −0.02em | 650 | hero figure (one per screen) |
| `figure` | 40 / 1.05, wdth 112 | 650 | detail amount |
| `title` | 28 / 1.15 | 650 | screen title |
| `heading` | 20 / 1.25 | 650 | sheet title, section |
| `body` | 17 / 1.4 | 500 | row label, input |
| `support` | 15 / 1.45 | 400 | secondary lines |
| `caption` | 13 / 1.4 | 500–600 | metadata, labels; uppercase + 0.06em for section labels |
| `voice` | 19–22, Newsreader italic | 400 | greeting, onboarding line |

## Space, radius, elevation

- Spacing scale 4 · 8 · 12 · 16 · 20 · 24 · 32 · 48. Screen gutter 20. Row height ≥ 64 with 44 avatar.
- Radius: 14 controls · 18 buttons · 22 account modules · 28 top of sheets · 999 only for badges.
- Elevation: none in light except sheets (`0 -8px 32px rgb(11 23 32 / .12)`); dark uses surface steps, no shadow.
- Touch: 44 min, 56 for primary buttons and keypad keys.

## Implementation notes

- Web: CSS custom properties under `[data-space="personal"]` with `prefers-color-scheme` and a manual override.
- Expo: export the same table as a typed `tokens.ts` (`light` / `dark`), consumed through a `useTheme()` hook. One source
  file generates both (`scripts/` — to write in P3).
