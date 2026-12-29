"use client";
import { useEffect } from "react";

/** Browser bars that slide away also change the visible height by a few dozen pixels; a keyboard takes far more. */
const KEYBOARD_MIN_PX = 120;

/**
 * Height covered by the on-screen keyboard, published on <html> as --k-keyboard. Safari on iPhone draws the keyboard
 * over the page without resizing it (100dvh does not change), so dialogs and sheets use this value to stay above it.
 * A pinch zoom also shrinks the visual viewport: it is not a keyboard and is ignored.
 */
export function useKeyboardInset() {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const root = document.documentElement;
    const update = () => {
      const covered = view.scale > 1.01 ? 0 : Math.round(window.innerHeight - view.height - view.offsetTop);
      root.style.setProperty("--k-keyboard", `${covered >= KEYBOARD_MIN_PX ? covered : 0}px`);
    };
    view.addEventListener("resize", update);
    view.addEventListener("scroll", update);
    return () => { view.removeEventListener("resize", update); view.removeEventListener("scroll", update); root.style.removeProperty("--k-keyboard"); };
  }, []);
}
