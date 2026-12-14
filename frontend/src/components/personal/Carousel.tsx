"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

interface Props {
  label: string;
  items: { key: string; node: ReactNode }[];
  /** Dots under the track (components.md: accounts carousel shows them only beyond 4 items). */
  dots?: boolean;
}

const DRAG_ADVANCE = 0.18;

/**
 * Horizontal carousel (motion.md): scroll-snap, the neighbour stays visible, one card per gesture, clickable dots,
 * mouse drag advancing past 18 % of a card, no autoplay. Exposed as a list with aria-roledescription="carrousel".
 */
export function Carousel({ label, items, dots = false }: Props) {
  const track = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  const cards = () => Array.from(track.current?.children ?? []) as HTMLElement[];
  const goTo = (i: number) => {
    const el = cards()[Math.max(0, Math.min(items.length - 1, i))];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (el && track.current) track.current.scrollTo({ left: el.offsetLeft - track.current.offsetLeft - parseFloat(getComputedStyle(track.current).paddingLeft), behavior: reduced ? "auto" : "smooth" });
  };

  useEffect(() => {
    const t = track.current;
    if (!t) return;
    const onScroll = () => {
      const left = t.scrollLeft;
      const offsets = cards().map((c) => c.offsetLeft - t.offsetLeft - parseFloat(getComputedStyle(t).paddingLeft));
      let best = 0;
      offsets.forEach((o, i) => { if (Math.abs(o - left) < Math.abs((offsets[best] ?? 0) - left)) best = i; });
      setIndex(best);
    };
    t.addEventListener("scroll", onScroll, { passive: true });
    return () => t.removeEventListener("scroll", onScroll);
  }, [items.length]);

  return (
    <div>
      <ul
        ref={track}
        className="ps-carousel"
        aria-label={label}
        aria-roledescription="carrousel"
        data-dragging={dragging ? "true" : undefined}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse" || !track.current) return;
          drag.current = { x: e.clientX, left: track.current.scrollLeft, moved: false };
        }}
        onPointerMove={(e) => {
          if (!drag.current || !track.current) return;
          const dx = e.clientX - drag.current.x;
          if (!drag.current.moved && Math.abs(dx) > 4) { drag.current.moved = true; setDragging(true); }
          if (drag.current.moved) track.current.scrollLeft = drag.current.left - dx;
        }}
        onPointerUp={(e) => {
          if (!drag.current) return;
          const { x, moved } = drag.current;
          drag.current = null;
          setDragging(false);
          if (!moved) return;
          const width = cards()[index]?.offsetWidth ?? 1;
          const dx = e.clientX - x;
          goTo(Math.abs(dx) > width * DRAG_ADVANCE ? index + (dx < 0 ? 1 : -1) : index);
        }}
        onClickCapture={(e) => { if (dragging) { e.preventDefault(); e.stopPropagation(); } }}
        onPointerLeave={() => { if (drag.current) { drag.current = null; setDragging(false); goTo(index); } }}
      >
        {items.map((it, i) => (
          <li key={it.key} aria-roledescription="diapositive" aria-label={`${i + 1} sur ${items.length}`}>{it.node}</li>
        ))}
      </ul>
      {dots && items.length > 1 ? (
        <div className="ps-dots">
          {items.map((it, i) => (
            <button key={it.key} type="button" className="ps-dot" aria-label={`Aller à l'élément ${i + 1}`} aria-current={i === index ? "true" : undefined} onClick={() => goTo(i)} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
