# Components — KORAYA Personnel

Each entry: purpose · anatomy · states · rules. Build once, share web + Expo (same props, same names).

## AccountModule (carousel item)
- Purpose: one account, touchable, in the home carousel and the accounts list.
- Anatomy: module glyph (kind colour) · name · sub-name · nature ("Estimé" / "Non déclaré") · figure or call to action.
- Size 156 × 168, radius 22, `surface`. Selected (account screen header): grows to full width with a shared-element transition.
- Without declaration: no figure; the call to action "Déclarer un solde" replaces it.

## Carousel (accounts only)
- Horizontal, snap to start, 20 gutter, peek of the next item (≥ 24 px) so it reads as scrollable.
- Last item "Ajouter un compte" (dashed boundary). Pagination dots only if > 4 accounts.
- Keyboard/screen reader: a list with `aria-roledescription="carrousel"`, each item a link. No autoplay, ever.
- One carousel per screen at most. Nowhere else in the app (no carousel of insights, no carousel of tips).

## HeroFigure
- Label (nature + currency) · display figure · basis line (what it is made of), linked to its explanation.
- Number transition on change only (480 ms digit roll), never on first paint.

## OperationRow
- 44 avatar (initial or transfer icon) · label · support line (category · account · origin) · signed amount.
- Excluded: 60 % opacity, label struck, support line says "Exclue · motif".
- Swipe left (touch only) reveals "Exclure"; long-press opens the detail sheet. Both also reachable in the detail screen.

## OriginBadge / StateBadge
- Importée (download icon) · Déclarée (pen) · Exclue (dashed outline) · Correction · Virement. Text always present.

## BottomSheet
- Radius 28 top, grabber 40 × 5, scrim 60 % navy. Detents: medium (50 %) and large (full minus 64).
- Drag to dismiss beyond 1/3; focus trapped; Escape/back closes; keyboard pushes content, never covers the primary button.

## Keypad
- 3 × 4, keys 56 high, `000` and backspace. Haptic tick on each key (native only). Amount grows from the caret.

## SegmentedControl
- 2–3 options, track `raised`, thumb `surface` sliding 200 ms. Used for Dépense/Entrée, Opérations/Déclarations.

## BasisCard
- Declared figure + date · flows since (count) · estimated result. The arithmetic is visible; nothing else explains a balance.

## FlowBars (analytics)
- Horizontal bars per category, one hue (`action`), sorted, value at the end, max 6 + "Autres".
- Month strip above: 6 months of net (in vs out) as paired bars; tap a month to set the period.

## Toast / Confirmation
- Success: bottom toast 3 s with "Annuler" when the action is reversible (exclusion, unlink, withdrawal).
- First account / first declaration: full-width moment with the cube assembling (once, then never again).

## TabBar
- Accueil · Comptes · [+] · Analyse · Profil. Active: ink + 4 px champagne dot. Central add 56, `action` colour.

## Empty / Loading / Error
- Skeleton = the exact shape of the screen; > 3 s adds a sentence. Empty states carry one illustration and one action.
- Error banner: icon + what happened + what to do. Conflict (409): "Comparer" never silently overwrites.

## Récit modulaire additions (P2 consolidated)

- **Pocket carousel** (Home): 260 px cards in account colour, illustration per kind, estimated figure + « déclaré le … + n
  opérations », last card « Ajouter une poche ». Snap, neighbour visible, dots.
- **« À la une » carousel** (Home): insight cards (forest donut, Latérite profonde story, photo). Each states a true fact
  computed from loaded data; never advice.
- **Stacked wallet** (Accounts): cards overlap at 76 px; tap one to expand it to its calculation (déclaré + opérations =
  estimé) with Ouvrir / Déclarer.
- **Account pager** (Account): header swipes between accounts, colour follows the account; calc card with timeline below.
- **Sources carousel** (Accounts): where operations come from (statement import, T-Money export, manual, import).
- **Add sheet**: Dépense / Entrée / Virement, in-app keypad, account and category chips, label; transfer shows sent and
  received and the computed fee before validation. Toast « Annuler » after save.
- **Analytics views**: month bars (partial month marked *), Catégories (expand to operations), Flux (account → category
  sankey, filter by account), Jours (calendar heatmap, tap a day). Every figure comes from `personal-analytics` for the period; the client draws, never aggregates.
