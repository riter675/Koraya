"use client";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";

interface Toast { id: number; kind: "success" | "error" | "info"; text: string; traceId?: string }
const Ctx = createContext<{ notify: (t: Omit<Toast, "id">) => void } | null>(null);

/** Polite announcements for completed actions; errors that need action stay inline in their form instead. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const notify = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs.slice(-3), { ...t, id }]);
    setTimeout(() => dismiss(id), lifetime(t.kind));
  }, [dismiss]);
  const value = useMemo(() => ({ notify }), [notify]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div aria-live="polite" role="status" className="k-toasts pointer-events-none fixed right-[max(1rem,var(--k-safe-x))] z-50 flex w-[min(24rem,calc(100%-2rem))] flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} className="k-toast pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-lg border border-line bg-surface p-3 text-sm shadow-overlay">
            {t.kind === "success" ? <CheckCircle2 aria-hidden className="size-5 shrink-0 text-success" />
              : t.kind === "info" ? <Info aria-hidden className="size-5 shrink-0 text-info" />
              : <XCircle aria-hidden className="size-5 shrink-0 text-danger" />}
            <div className="min-w-0 flex-1">
              <p className="text-ink">{t.text}</p>
              {t.traceId ? <p className="mt-1 font-mono text-xs text-muted">Réf. {t.traceId}</p> : null}
            </div>
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Fermer la notification" className="k-hit -m-1 flex size-8 items-center justify-center rounded-full text-muted hover:bg-ivory hover:text-navy">
              <X aria-hidden className="size-4" />
            </button>
            <span aria-hidden className={`k-toast-timer absolute inset-x-0 bottom-0 h-0.5 ${t.kind === "success" ? "bg-success/50" : t.kind === "info" ? "bg-info/50" : "bg-danger/50"}`}
              style={{ animationDuration: `${lifetime(t.kind)}ms` }} />
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

const lifetime = (kind: Toast["kind"]) => (kind === "error" ? 10000 : 5000);

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useToast outside ToastProvider");
  return c.notify;
}
