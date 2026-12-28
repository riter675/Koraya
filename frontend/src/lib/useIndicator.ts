"use client";
import { useEffect, useLayoutEffect, useRef } from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Sliding selection mark for tabs and segmented controls: measures the selected item and publishes its box on the
 * container as --ind-x / --ind-y / --ind-w / --ind-h. The stylesheet draws and moves the mark, so there is no inline
 * style in the markup and reduced motion is handled in CSS. The first position is set without a transition.
 */
export function useIndicator<T extends HTMLElement>(selected: string, selector: string) {
  const ref = useRef<T>(null);
  useIsoLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const place = () => {
      const item = box.querySelector<HTMLElement>(selector);
      if (!item) return;
      box.style.setProperty("--ind-x", `${item.offsetLeft}px`);
      box.style.setProperty("--ind-y", `${item.offsetTop}px`);
      box.style.setProperty("--ind-w", `${item.offsetWidth}px`);
      box.style.setProperty("--ind-h", `${item.offsetHeight}px`);
    };
    place();
    const frame = requestAnimationFrame(() => { box.dataset.indicator = "ready"; });
    // Fonts, zoom, text size and rotation move the boxes: the mark follows at once. Only a new choice slides, otherwise
    // the mark would cross the page on a resize and widen it for the length of the slide.
    let width = box.offsetWidth;
    let restore = 0;
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      if (box.offsetWidth !== width) {
        width = box.offsetWidth;
        delete box.dataset.indicator;
        cancelAnimationFrame(restore);
        restore = requestAnimationFrame(() => { restore = requestAnimationFrame(() => { box.dataset.indicator = "ready"; }); });
      }
      place();
    });
    watch?.observe(box);
    for (const child of Array.from(box.children)) watch?.observe(child);
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(restore); watch?.disconnect(); };
  }, [selected, selector]);
  return ref;
}
