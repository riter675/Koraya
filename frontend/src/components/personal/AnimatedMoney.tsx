"use client";
import { useEffect, useRef, useState } from "react";
import { formatPersonalMoney } from "@/features/personal/money";

/**
 * A backend figure that rolls to its new value when it changes (650 ms, ease-out cubic), never on first paint.
 * The frames in between are drawn only: they are never shown to assistive technology, stored or reused. Screen
 * readers get the final value, once. Under reduced motion, or beyond exact JS integers, the value just changes.
 */
export function AnimatedMoney({ amountMinor, currency, signed, className }: { amountMinor: number; currency: string; signed?: boolean; className?: string }) {
  const [shown, setShown] = useState(amountMinor);
  const previous = useRef(amountMinor);
  useEffect(() => {
    const from = previous.current;
    previous.current = amountMinor;
    if (from === amountMinor) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !Number.isSafeInteger(from) || !Number.isSafeInteger(amountMinor)) { setShown(amountMinor); return; }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 650);
      const eased = 1 - (1 - t) ** 3;
      setShown(t >= 1 ? amountMinor : Math.round(from + (amountMinor - from) * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [amountMinor]);
  const final = formatPersonalMoney(amountMinor, currency, { signed });
  return (
    <span className={className}>
      <span aria-hidden>{formatPersonalMoney(shown, currency, { signed })}</span>
      <span className="sr-only">{final}</span>
    </span>
  );
}
