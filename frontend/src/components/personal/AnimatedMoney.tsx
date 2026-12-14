"use client";
import { useEffect, useRef, useState } from "react";
import { formatPersonalMoney } from "@/features/personal/money";
import { toBigInt, type Minor } from "@/lib/formatting/money";

const SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const isSafe = (v: bigint) => v <= SAFE && v >= -SAFE;

/**
 * A backend figure that rolls to its new value when it changes (650 ms, ease-out cubic), never on first paint.
 * The frames in between are drawn only: they are never shown to assistive technology, stored or reused. Screen
 * readers get the final value, once. Under reduced motion, or beyond exact JS integers, the value just changes.
 */
export function AnimatedMoney({ amountMinor, currency, signed, className }: { amountMinor: Minor; currency: string; signed?: boolean; className?: string }) {
  const [shown, setShown] = useState<Minor>(amountMinor);
  const previous = useRef<Minor>(amountMinor);
  // Compared by value: the same amount may arrive as a number once and as a string (beyond 2^53 − 1) another time.
  const target = toBigInt(amountMinor).toString();
  useEffect(() => {
    const from = toBigInt(previous.current);
    const to = toBigInt(amountMinor);
    previous.current = amountMinor;
    if (from === to) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Frames are interpolated with doubles, so only between exact JS integers; larger amounts just change.
    if (reduced || !isSafe(from) || !isSafe(to)) { setShown(amountMinor); return; }
    const a = Number(from);
    const b = Number(to);
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 650);
      const eased = 1 - (1 - t) ** 3;
      setShown(t >= 1 ? amountMinor : Math.round(a + (b - a) * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the value, not on its representation
  }, [target]);
  const final = formatPersonalMoney(amountMinor, currency, { signed });
  return (
    <span className={className}>
      <span aria-hidden>{formatPersonalMoney(shown, currency, { signed })}</span>
      <span className="sr-only">{final}</span>
    </span>
  );
}
