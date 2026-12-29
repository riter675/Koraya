# Motion — KORAYA Personnel

Motion shows where the money went. It never decorates. Live demos: canvas page 1, « Mouvement ».
Entrances `cubic-bezier(.2,.8,.2,1)`; sheets `(.2,.9,.25,1)` in, `(.4,0,1,1)` out; cube spring `(.34,1.45,.64,1)`.
Only `transform` and `opacity` animate (plus bar width in charts). Never delay a financial action behind an animation.

| Moment | Duration | Curve | Haptic iOS | Haptic Android | Reduced motion |
|---|---|---|---|---|---|
| Cube assembly (end of onboarding, first account) | 620 ms × 3, 90 ms stagger | spring | notificationSuccess | CONFIRM | cube shown assembled, 120 ms fade |
| Number change | 650 ms | ease-out cubic | — | — | final value at once; screen reader reads it once |
| Carousel snap | native (~300 ms) | native + scroll-snap | selectionChanged | CLOCK_TICK | snap without animated inertia |
| Sheet open / close | 340 / 220 ms; drag-close past 120 px | see above | impactLight on open | KEYBOARD_TAP | 120 ms fade |
| Card → account detail | 420 ms | shared element, damped spring | — | — | 150 ms cross-fade |
| Bars and categories | 480 ms, 40 ms stagger | ease-out | — | — | bars at value |
| Save success | toast 320 ms, row highlight 1.6 s | sheet curve | notificationSuccess | CONFIRM | no translation, fixed highlight |
| Input error | shake 3 × 6 px, 240 ms | linear | notificationError | REJECT | message only |
| Loading | skeleton after 300 ms, 200 ms fade | linear | — | — | static skeleton |

Carousel rules: one card per gesture, the neighbour stays visible (scale .94, opacity .72), clickable dots that stretch,
mouse drag advances past 18 % of a card, no autoplay.

Platforms: web CSS + Web Animations, View Transitions for card → detail (fallback none); SwiftUI
`.spring(response: 0.42, dampingFraction: 0.82)` + `matchedGeometryEffect`; Compose `spring(dampingRatio = 0.8,
stiffness = 380)` + `SharedTransitionLayout`; Expo needs Reanimated and expo-haptics, not installed yet (justify in P3).
