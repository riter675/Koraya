"use client";
import { useEffect, useId, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Button, type ButtonProps } from "./Button";
import { ConfirmDialog } from "./ConfirmDialog";

/** Same length as --duration-hold in globals.css. */
export const HOLD_MS = 900;

interface Props extends Pick<ButtonProps, "size" | "variant" | "loading" | "disabled" | "className"> {
  /** Visible label, e.g. « Maintenir pour confirmer ». */
  children: ReactNode;
  onConfirm: () => void;
  /** The classic confirmation, for the keyboard, assistive technologies and reduced motion. */
  dialog: { title: string; body: ReactNode; confirmLabel: string };
}

/**
 * Hold to confirm, for a decision that should not happen by a stray tap. With a mouse or a finger the button is held
 * for 900 ms; letting go earlier changes nothing and says how to do it. A click that does not come from a pointer
 * (Enter, Space, screen reader) and any click under reduced motion open an ordinary confirmation dialog instead: holding
 * is never the only way (WCAG 2.5.1).
 */
export function HoldButton({ children, onConfirm, dialog, loading, disabled, className, ...rest }: Props) {
  const [holding, setHolding] = useState(false);
  const [hint, setHint] = useState(false);
  const [asking, setAsking] = useState(false);
  const timer = useRef<number | null>(null);
  const hintId = useId();
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const stop = () => {
    if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; }
    setHolding(false);
  };
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);

  const start = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || loading || disabled || reduced()) return;
    setHint(false);
    setHolding(true);
    timer.current = window.setTimeout(() => { timer.current = null; setHolding(false); onConfirm(); }, HOLD_MS);
  };
  const release = () => { if (timer.current !== null) { stop(); setHint(true); } };
  const click = (e: MouseEvent<HTMLButtonElement>) => {
    // detail is 0 when the click comes from the keyboard or an assistive technology.
    if (e.detail === 0 || reduced()) setAsking(true);
  };

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <Button {...rest} loading={loading} disabled={disabled} className={cx("k-hold", className)} data-holding={holding || undefined}
        aria-describedby={hint ? hintId : undefined} onPointerDown={start} onPointerUp={release} onPointerLeave={release} onPointerCancel={stop}
        onContextMenu={(e) => { if (holding) e.preventDefault(); }} onClick={click}>
        {children}
      </Button>
      <span id={hintId} role="status" className={hint ? "text-xs text-muted" : "sr-only"}>{hint ? "Gardez appuyé jusqu'au bout." : ""}</span>
      <ConfirmDialog open={asking} onClose={() => setAsking(false)} title={dialog.title} confirmLabel={dialog.confirmLabel}
        onConfirm={async () => { onConfirm(); }}>{dialog.body}</ConfirmDialog>
    </div>
  );
}
