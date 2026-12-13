# Motion — KORAYA Personnel

Curve `--ease-k: cubic-bezier(.2,.8,.2,1)` (entrances, state changes). Exits: `cubic-bezier(.4,0,1,1)` at 70 % of the entrance duration.
Durations: `instant 120` · `quick 200` · `move 320` · `story 480`. Reduced motion: every entry below becomes a 120 ms opacity fade.

| Moment | Trigger | Animation | Duration | Notes |
|---|---|---|---|---|
| Brand assembly | splash, onboarding, first account created | the three cube modules rise into place, 60 ms stagger | 3 × 420 | once per session; never blocks input |
| Onboarding pages | swipe | illustration parallax 0.4×, text cross-fade | 320 | swipe follows the finger; velocity snap |
| Account open | tap module | shared element: module expands to header, list rises | 320 | back reverses it |
| Carousel | drag | native snap; selected module scale 1 → 1.02 | 200 | no autoplay |
| Sheet | open/close | translateY 100 % → 0, scrim 0 → 60 % | 320 / 220 | drag-to-dismiss |
| Number roll | figure changes | digits roll from old to new value | 480 | not on first paint |
| Chart draw | analytics enter, period change | bars grow from baseline, 40 ms stagger | 480 | max 6 bars animate |
| Press | touch down | scale .97 | 120 | transform only |
| Save | operation saved | sheet closes, the row slides into the list highlighted 1 s | 320 | haptic success (native) |
| Exclude | confirm | row fades to 60 %, strike draws left→right | 200 | toast with Annuler |
| Skeleton | loading | shimmer 1.2 s linear | loop | stop when data arrives |

Implementation: web CSS transitions + View Transitions API where supported (fallback: none); Expo Reanimated 3
(`withTiming`, shared element via layout animations). Only `transform` and `opacity` animate.
