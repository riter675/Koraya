"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { currentOpener } from "@/lib/opener";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}

/**
 * Modal built on the native <dialog>: focus trap, Escape, inert background and top layer come from the browser.
 * Focus returns to the opener on close.
 */
export function Dialog({ open, onClose, title, description, children, footer, wide }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = currentOpener();
      d.showModal();
    } else if (!open && d.open) {
      d.close();
      opener.current?.focus();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className={`bottom-[var(--k-keyboard)] m-auto w-[calc(100%-2rem)] ${wide ? "max-w-3xl" : "max-w-lg"} rounded-xl border border-line bg-surface p-0 text-ink shadow-overlay backdrop:bg-scrim/50`}
    >
      {open ? (
        <div className="k-dialog-body flex flex-col">
          <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
            <div>
              <h2 id={titleId} className="k-section text-navy">{title}</h2>
              {description ? <p id={descId} className="mt-1 text-sm text-muted">{description}</p> : null}
            </div>
            <button type="button" onClick={onClose} className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-ivory hover:text-navy" aria-label="Fermer">
              <X aria-hidden className="size-5" />
            </button>
          </header>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-6 py-5 max-sm:px-5">{children}</div>
          {footer ? <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-6 py-4">{footer}</footer> : null}
        </div>
      ) : null}
    </dialog>
  );
}
