"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/lib/cx";

export interface HomeSlide { id: string; label: string; content: ReactNode }

/**
 * Phones only: the glass pane of the opening becomes a row of panes the visitor slides to the left, over the same
 * photograph, so the home holds on one screen. It never moves by itself: a pane that leaves while it is being read is
 * worse than a long page. The next pane shows at the edge and the dots name and count them. Plain scroll snapping: it
 * works without JavaScript. From 640 px only the first pane is shown, and the page has its full sections.
 */
export function HomeSlides({ first, rest }: { first: HomeSlide; rest: HomeSlide[] }) {
  const slides = [first, ...rest];
  const row = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);

  const show = (i: number) => {
    const r = row.current;
    const pane = r?.children[i] as HTMLElement | undefined;
    if (r && pane) r.scrollTo({ left: pane.offsetLeft - parseFloat(getComputedStyle(r).paddingLeft) });
  };

  useEffect(() => {
    const r = row.current;
    if (!r) return;
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setCurrent([...r.children].indexOf(e.target));
    }, { root: r, threshold: 0.6 });
    for (const pane of r.children) seen.observe(pane);
    // Addresses shared before the dedicated pages existed (/#personnel): their section is a pane here.
    const at = [...r.children].findIndex((p) => `#${(p as HTMLElement).dataset.slide}` === location.hash);
    if (at > 0) show(at);
    return () => seen.disconnect();
  }, []);

  return (
    <div role="region" aria-label="Présentation de KORAYA" className="max-sm:mt-auto sm:contents">
      <div ref={row} data-slides className="k-slides sm:contents">
        {slides.map((s, i) => (
          <div key={s.id} data-slide={s.id} className={i === 0 ? "sm:contents" : "sm:hidden"}>{s.content}</div>
        ))}
      </div>
      <div className="relative flex justify-center pb-[max(0.25rem,var(--k-safe-bottom))] sm:hidden">
        {slides.map((s, i) => (
          <button key={s.id} type="button" aria-label={`${s.label}, ${i + 1} sur ${slides.length}`} aria-current={i === current ? "true" : undefined} onClick={() => show(i)}
            className="group grid h-8 min-w-8 place-items-center">
            <span className={cx("block h-2 rounded-full transition-[width,background-color] duration-[var(--duration-transition)] motion-reduce:transition-none", i === current ? "w-6 bg-navy" : "w-2 bg-navy/55")} />
          </button>
        ))}
      </div>
    </div>
  );
}
