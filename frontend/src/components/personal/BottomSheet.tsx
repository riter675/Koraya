"use client";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { currentOpener } from "@/lib/opener";

type Detent = "medium" | "large";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  detent?: Detent;
  /** Primary action kept at the bottom, never covered by the keyboard. */
  footer?: ReactNode;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
/** What the keyboard can reach: the grabber is not displayed on wide screens, where the sheet is a centred dialog. */
const focusables = (node: HTMLElement | null) =>
  Array.from(node?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((el) => getComputedStyle(el).display !== "none");
const CLOSE_DRAG_PX = 120;

/**
 * Bottom sheet (components.md, motion.md): modal dialog, focus trapped and restored, Escape and the scrim close it,
 * dragging the grabber down past 120 px dismisses it, the grabber also toggles medium/large from the keyboard.
 * Rendered inside the Personnel scope (no portal) so its tokens apply.
 */
export function BottomSheet(props: Props) {
  // Mounted only while open: each opening starts fresh (detent, focus) without resetting state in an effect.
  return props.open ? <SheetBody {...props} /> : null;
}

function SheetBody({ onClose, title, children, detent = "medium", footer }: Props) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const restore = useRef<HTMLElement | null>(null);
  const drag = useRef<{ start: number; dy: number } | null>(null);
  const [closing, setClosing] = useState(false);
  const [size, setSize] = useState<Detent>(detent);

  const close = useCallback(() => {
    if (closing) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setClosing(true);
    window.setTimeout(() => { setClosing(false); onClose(); }, reduced ? 120 : 180);
  }, [closing, onClose]);

  useEffect(() => {
    restore.current = currentOpener();
    const node = ref.current;
    (node?.querySelector<HTMLElement>("[data-autofocus]") ?? focusables(node)[0] ?? node)?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      restore.current?.focus?.();
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); close(); return; }
    if (e.key !== "Tab" || !ref.current) return;
    const items = focusables(ref.current);
    if (items.length === 0) { e.preventDefault(); return; }
    const first = items[0]!, last = items[items.length - 1]!;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    drag.current = { start: e.clientY, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current || !ref.current) return;
    drag.current.dy = Math.max(0, e.clientY - drag.current.start);
    ref.current.style.transform = `translateY(${drag.current.dy}px)`;
  };
  const onPointerUp = () => {
    const dy = drag.current?.dy ?? 0;
    drag.current = null;
    if (ref.current) ref.current.style.transform = "";
    if (dy > CLOSE_DRAG_PX) close();
  };

  return (
    <>
      <div className="ps-scrim" aria-hidden onClick={close} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="ps-sheet"
        data-detent={size}
        data-closing={closing ? "true" : undefined}
        onKeyDown={onKeyDown}
      >
        <button
          type="button"
          className="ps-grabber"
          aria-label={size === "medium" ? "Agrandir la feuille" : "Réduire la feuille"}
          onClick={() => { if (!drag.current) setSize((s) => (s === "medium" ? "large" : "medium")); }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
        <div className="ps-sheet-head">
          <h2 id={titleId} className="ps-heading">{title}</h2>
          <button type="button" className="ps-button" data-variant="quiet" data-size="small" onClick={close}>
            Fermer
          </button>
        </div>
        {children}
        {footer ? <div className="ps-sheet-footer">{footer}</div> : null}
      </div>
    </>
  );
}
