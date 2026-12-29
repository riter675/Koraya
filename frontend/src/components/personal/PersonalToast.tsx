"use client";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

interface ToastInput {
  text: string;
  /** Offered only when the backend can truly undo the action (D1: cancellation, exclusion, unlink, withdrawal). */
  action?: { label: string; run: () => void | Promise<void> };
}
interface Item extends ToastInput { id: number }

const Ctx = createContext<((t: ToastInput) => void) | null>(null);
const LIFETIME_MS = 3_000;
const WITH_ACTION_MS = 6_000;

/**
 * Personnel toast: bottom, above the tab bar, 3 s (6 s when it offers an action, so it can be reached in time).
 * Announced politely; the action is a real button, reachable by keyboard.
 */
export function PersonalToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const notify = useCallback((t: ToastInput) => {
    const id = ++seq.current;
    setItems((xs) => [...xs.slice(-2), { ...t, id }]);
    window.setTimeout(() => dismiss(id), t.action ? WITH_ACTION_MS : LIFETIME_MS);
  }, [dismiss]);
  const value = useMemo(() => notify, [notify]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="ps-toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="ps-toast">
            <span>{t.text}</span>
            {t.action ? (
              <button type="button" onClick={() => { dismiss(t.id); void t.action!.run(); }}>{t.action.label}</button>
            ) : null}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function usePersonalToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePersonalToast outside PersonalToastProvider");
  return c;
}
