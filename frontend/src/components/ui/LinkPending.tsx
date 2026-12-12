"use client";
import { useLinkStatus } from "next/link";

/**
 * Placed inside a next/link: while that link's navigation is pending, shows the top-of-window progress rule
 * and a small dot next to the label, so a click on a slow connection never looks ignored.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <>
      <span role="status" className="k-nav-progress"><span className="sr-only">Chargement de la page…</span></span>
      <span aria-hidden className="ml-auto size-1.5 animate-pulse rounded-full bg-gold" />
    </>
  );
}
