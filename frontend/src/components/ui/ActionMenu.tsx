"use client";
import { Ellipsis, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { cx } from "@/lib/cx";

export interface MenuAction { label: string; icon?: LucideIcon; onSelect: () => void; tone?: "danger"; disabled?: boolean }

const GAP = 6, EDGE = 8;

/**
 * Secondary actions of one row or card, behind one button (ARIA menu button). The main action of the row stays visible
 * beside it. The list opens in the top layer, so a scrolling table or a dialog never cuts it. Arrows, Home, End and a first
 * letter move; Escape and a choice give the focus back to the button, Tab closes and goes on.
 */
export function ActionMenu({ label, items, className }: {
  /** Names the thing acted on, e.g. « Actions pour Ecobank ». */
  label: string; items: readonly MenuAction[]; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const from = useRef<"first" | "last">("first");
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const entries = () => Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? []);
  const close = useCallback((refocus: boolean) => { setOpen(false); if (refocus) trigger.current?.focus(); }, []);

  useLayoutEffect(() => {
    const menu = list.current, button = trigger.current;
    if (!open || !menu || !button) return;
    menu.showPopover?.();
    // Below the button and aligned with its right edge; above it when the room is there instead.
    const place = () => {
      const b = button.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
      const up = b.bottom + GAP + h > window.innerHeight - EDGE && b.top - GAP - h > EDGE;
      menu.dataset.side = up ? "top" : "bottom";
      menu.style.top = `${up ? b.top - GAP - h : b.bottom + GAP}px`;
      menu.style.left = `${Math.max(EDGE, Math.min(b.right - w, window.innerWidth - w - EDGE))}px`;
    };
    place();
    const all = entries();
    (from.current === "last" ? all.at(-1) : all[0])?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !trigger.current?.contains(t)) close(false);
    };
    // The page moved under it: closing is clearer than a list that follows or floats away from its row.
    const moved = (e: Event) => { if (!(e.target instanceof Node && list.current?.contains(e.target))) close(list.current?.contains(document.activeElement) ?? false); };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", moved);
    window.addEventListener("scroll", moved, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", moved);
      window.removeEventListener("scroll", moved, true);
    };
  }, [open, close]);

  const show = (at: "first" | "last") => { from.current = at; setOpen(true); };
  const onTrigger = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    show(e.key === "ArrowDown" ? "first" : "last");
  };
  const onMenu = (e: KeyboardEvent) => {
    if (e.key === "Tab") { close(true); return; } // from the button, Tab then goes to the next control
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); return; }
    const all = entries(), at = all.indexOf(document.activeElement as HTMLButtonElement), n = all.length;
    const next = e.key === "ArrowDown" ? (at + 1) % n : e.key === "ArrowUp" ? (at - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1
      : e.key.length === 1 && /\p{L}/u.test(e.key) ? [...all.keys()].map((i) => (at + 1 + i) % n).find((i) => all[i]!.textContent!.trim().toLowerCase().startsWith(e.key.toLowerCase())) : undefined;
    if (next === undefined) return;
    e.preventDefault();
    all[next]?.focus();
  };

  return (
    <span className={cx("inline-flex", className)}>
      <button ref={trigger} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        className="k-menu-button" onClick={() => (open ? close(false) : show("first"))} onKeyDown={onTrigger}>
        <Ellipsis aria-hidden className="size-5" />
      </button>
      {open ? (
        <div ref={list} id={id} role="menu" aria-label={label} popover="manual" className="k-menu k-glass" onKeyDown={onMenu}>
          {items.map(({ label: text, icon: Icon, onSelect, tone, disabled }) => (
            <button key={text} type="button" role="menuitem" tabIndex={-1} aria-disabled={disabled || undefined} data-tone={tone} className="k-menu-item"
              onClick={(e) => { e.stopPropagation(); if (disabled) return; close(true); onSelect(); }}>
              {Icon ? <Icon aria-hidden className="size-4" /> : null}{text}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}
