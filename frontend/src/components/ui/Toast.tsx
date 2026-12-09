"use client";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, X, XCircle } from "lucide-react";

interface Toast { id: number; kind: "success" | "error"; text: string; traceId?: string }
const Ctx = createContext<{ notify: (t: Omit<Toast, "id">) => void } | null>(null);

/** Polite announcements for completed actions; errors that need action stay inline in their form instead. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const notify = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs.slice(-3), { ...t, id }]);
    setTimeout(() => dismiss(id), t.kind === "error" ? 10000 : 5000);
  }, [dismiss]);
  const value = useMemo(() => ({ notify }), [notify]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(24rem,calc(100%-2rem))] flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} className="pointer-events-auto flex items-start gap-3 rounded-md border border-line bg-white p-3 text-sm shadow-overlay">
            {t.kind === "success" ? <CheckCircle2 aria-hidden className="size-5 text-success" /> : <XCircle aria-hidden className="size-5 text-danger" />}
            <div className="min-w-0 flex-1">
              <p className="text-graphite">{t.text}</p>
              {t.traceId ? <p className="mt-1 font-mono text-xs text-muted">Réf. {t.traceId}</p> : null}
            </div>
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Fermer la notification" className="text-muted hover:text-navy">
              <X aria-hidden className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useToast outside ToastProvider");
  return c.notify;
}
