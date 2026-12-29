# KORAYA on iPhone

The web application is the KORAYA people open in Safari on an iPhone, for Personnel and Entreprise alike. It keeps one
design system: the rules below adapt spacing, targets and overlays to the device; colours, type and components are the
same everywhere. (`mobile/` is a separate Expo application, not covered here.)

## Rules

| Subject | Rule | Where |
|---|---|---|
| Safe areas | Pages are drawn edge to edge (`viewport-fit=cover`). Shells and fixed elements add `--k-safe-top`, `--k-safe-bottom`, `--k-safe-x` | `globals.css` `:root`, `.k-gutter`, `.k-gutter-app` |
| Keyboard | Safari draws the keyboard over the page without resizing it. `--k-keyboard` holds its height; dialogs and sheets sit above it | `lib/useKeyboardInset.ts`, `.k-dialog-body`, `.ps-sheet` |
| Fields | 16 px text below `lg`: Safari zooms into any smaller field. Zoom itself is never disabled | `components/ui/Field.tsx` |
| Targets | 44 × 44 px below `lg`; a control drawn smaller takes `.k-hit`. In a table the whole row is the target | `Button`, `.k-hit` |
| Drawer | Native `<dialog>`, focus kept inside, page locked behind; on a short screen the whole drawer scrolls | `AppShell.tsx` `Drawer` |
| Focus return | Safari does not focus a tapped button: `currentOpener()` remembers it, so closing an overlay gives the focus back | `lib/opener.ts` |
| Dragged handles | `touch-action: none`, or Safari turns the drag into a scroll | `.ps-grabber` |

Never write `env(safe-area-inset-*)` in a component: use the variables, which the tests can set.

## Tests

```
npx playwright install webkit   # once
npm run build && npm run e2e:ios
```

`playwright.ios.config.ts` runs WebKit, Safari's engine, at three iPhone sizes (320 × 568, 393 × 852, 440 × 956) and in
landscape, then replays the ordinary journeys (`tests/e2e`) in it. The production Content Security Policy asks for HTTPS, which WebKit also
applies to `http://localhost`; `tests/ios/http-relay.mjs` removes that single directive, for the tests only. CI does not run this suite.

WebKit on a computer has no notch, no Safari bars and no iOS keyboard: safe areas and the keyboard are simulated.

## Only a real iPhone can show

- The real notch, Dynamic Island, home indicator and collapsing address bar.
- The iOS keyboard, its « OK » bar, password suggestions, the native date wheel and select list.
- Edge swipe back, sheet drag with a finger, rubber-band scrolling, VoiceOver.
- Importing from Files, downloading a CSV or Excel file, returning to a suspended tab with the session intact.

## Known limits

- The text size chosen in iOS Settings does not reach web pages; Safari's own « aA » size and pinch zoom do.
- A site added to the home screen opens in Safari as an ordinary page, not as a stand-alone application.
