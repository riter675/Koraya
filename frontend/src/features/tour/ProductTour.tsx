"use client";
import { Compass, X } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/Button";
import { ROLE_LABELS, type PermissionSet } from "@/lib/permissions";
import { stepsFor } from "./steps";
import { readTour, writeTour, type TourState } from "./tourState";

const CARD_W = 340;
const GAP = 14;

/** The visible element carrying `data-tour=name` (the sidebar exists twice when the mobile drawer is open). */
function findTarget(name: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`);
  return Array.from(all).find((el) => el.getClientRects().length > 0) ?? null;
}

/**
 * Short guided tour of the workspace. Non-modal: the page stays usable, nothing is blocked. It points at the
 * navigation entries this person can open, can be skipped at any step, pauses on Escape or close, and resumes
 * from the help page. Steps without a visible target (small screens) are shown as a centred card.
 */
export function ProductTour({ permissions, ready, role }: { permissions: PermissionSet; ready: boolean; role?: string | null }) {
  const [state, setState] = useState<TourState>({ kind: "done" });
  const [step, setStep] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const steps = stepsFor(permissions);

  // Read the stored progress once the permissions are known (the step list depends on them). `ready` only turns true
  // after the organization query resolves in the browser, so this never runs during server rendering or hydration.
  if (ready && !loaded) {
    const s = readTour();
    setLoaded(true);
    setState(s);
    if (s.kind === "go") {
      // Consume the request: from now on the tour is simply in progress, so a reload does not reopen it.
      const at = Math.min(s.step, steps.length - 1);
      setStep(at);
      writeTour({ kind: "paused", step: at });
    }
  }

  const save = useCallback((s: TourState) => { writeTour(s); setState(s); }, []);
  const start = () => { setStep(0); save({ kind: "paused", step: 0 }); };
  const close = useCallback((at: number) => { setStep(null); save({ kind: "paused", step: at }); }, [save]);
  const finish = () => { setStep(null); save({ kind: "done" }); };

  if (!ready) return null;
  if (step !== null && steps[step]) {
    return (
      <TourCard index={step} total={steps.length} step={steps[step]} permissions={permissions}
        onPrev={() => { setStep(step - 1); save({ kind: "paused", step: step - 1 }); }}
        onNext={() => { if (step + 1 >= steps.length) finish(); else { setStep(step + 1); save({ kind: "paused", step: step + 1 }); } }}
        onSkip={finish} onClose={() => close(step)} />
    );
  }
  if (state.kind !== "new") return null;
  return (
    <aside aria-label="Visite guidée" className="k-toast k-delayed fixed bottom-[calc(5rem+var(--k-safe-bottom))] left-[max(1rem,var(--k-safe-x))] z-40 w-[min(22rem,calc(100%-2rem))] rounded-lg border border-line bg-surface p-4 shadow-overlay lg:bottom-4 lg:left-[17rem]">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-forest-soft text-link"><Compass aria-hidden className="size-5" /></span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-navy">Nouveau sur KORAYA ?</p>
          <p className="mt-1 text-sm text-muted">
            Découvrez en une minute les écrans utiles{role && ROLE_LABELS[role] ? <> pour votre rôle de <strong className="font-semibold text-ink">{ROLE_LABELS[role].toLowerCase()}</strong></> : null}.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={start}>Commencer la visite</Button>
            <Button size="sm" variant="ghost" onClick={() => save({ kind: "later" })}>Plus tard</Button>
          </div>
        </div>
      </div>
    </aside>
  );
}

function TourCard({ index, total, step, permissions, onPrev, onNext, onSkip, onClose }: {
  index: number; total: number; step: ReturnType<typeof stepsFor>[number]; permissions: PermissionSet;
  onPrev: () => void; onNext: () => void; onSkip: () => void; onClose: () => void;
}) {
  const titleId = useId();
  const bodyId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties | null>(null);

  // Point at the target: highlight it, keep it in view, and place the card beside it (or centred if there is none).
  useLayoutEffect(() => {
    const target = step.target ? findTarget(step.target) : null;
    target?.setAttribute("data-tour-active", "");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
    function place() {
      const h = card.current?.offsetHeight ?? 200;
      const r = target?.getBoundingClientRect();
      if (!r || window.innerWidth < 1024) { setPos(null); return; }
      const top = Math.max(16, Math.min(r.top + r.height / 2 - 40, window.innerHeight - h - 16));
      setPos({ position: "fixed", top, left: Math.min(r.right + GAP, window.innerWidth - CARD_W - 16) });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      target?.removeAttribute("data-tour-active");
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [step.target]);

  // Each step is announced by moving focus to its title; Escape pauses the tour.
  useEffect(() => { heading.current?.focus(); }, [index]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const last = index === total - 1;
  return (
    <div ref={card} role="dialog" aria-modal="false" aria-labelledby={titleId} aria-describedby={bodyId}
      style={pos ?? undefined}
      className={pos ? "k-toast z-50 w-[340px] rounded-lg border border-line bg-surface p-5 shadow-overlay transition-[top,left] duration-[var(--duration-transition)] ease-[var(--ease-architect)]"
        : "k-toast fixed inset-x-4 bottom-[calc(5rem+var(--k-safe-bottom))] z-50 mx-auto max-w-sm rounded-lg border border-line bg-surface p-5 shadow-overlay"}>
      {pos ? <span aria-hidden className="absolute top-9 -left-[7px] size-3 rotate-45 border-b border-l border-line bg-surface" /> : null}
      <div className="flex items-start justify-between gap-3">
        <p className="k-eyebrow text-link">Visite · {index + 1} sur {total}</p>
        <button type="button" onClick={onClose} aria-label="Fermer la visite (reprise possible depuis l'Aide)" className="k-hit -mt-1 -mr-1 rounded-sm p-1 text-muted hover:bg-canvas hover:text-navy">
          <X aria-hidden className="size-4" />
        </button>
      </div>
      <h2 ref={heading} id={titleId} tabIndex={-1} key={step.id} className="k-fade mt-2 font-display text-xl text-navy focus:outline-none">{step.title}</h2>
      <p id={bodyId} className="mt-1.5 text-sm leading-relaxed text-muted">{step.body(permissions)}</p>
      <div aria-hidden className="mt-4 flex gap-1">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`h-1 flex-1 rounded-full transition-colors duration-[var(--duration-transition)] ${i <= index ? "bg-forest" : "bg-line"}`} />
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <Button size="sm" variant="ghost" onClick={onSkip}>{last ? "Fermer" : "Passer la visite"}</Button>
        <div className="flex gap-2">
          {index > 0 ? <Button size="sm" variant="secondary" onClick={onPrev}>Précédent</Button> : null}
          <Button size="sm" onClick={onNext}>{last ? "Terminer" : "Suivant"}</Button>
        </div>
      </div>
    </div>
  );
}
