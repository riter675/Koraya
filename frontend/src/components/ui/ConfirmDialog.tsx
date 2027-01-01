"use client";
import { useState, type ReactNode } from "react";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { FormError } from "./ErrorPanel";

/**
 * Confirmation for an action with consequences (archive, restore). The error stays inside the dialog, in French, so the
 * person can read why the action was refused and act on it without losing context.
 */
export function ConfirmDialog({ open, onClose, title, children, confirmLabel, onConfirm, tone = "primary", dismissLabel = "Annuler" }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; confirmLabel: string;
  onConfirm: () => Promise<void>; tone?: "primary" | "danger"; /** Other word for leaving, when the action itself is a cancellation. */ dismissLabel?: string;
}) {
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  function close() { setErr(null); onClose(); }
  async function confirm() {
    setErr(null); setBusy(true);
    try { await onConfirm(); close(); } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={close} title={title}
      footer={<><Button variant="ghost" onClick={close}>{dismissLabel}</Button><Button variant={tone === "danger" ? "danger" : "primary"} loading={busy} onClick={() => void confirm()}>{confirmLabel}</Button></>}>
      <div className="flex flex-col gap-3 text-sm text-ink">
        <FormError error={err} />
        {children}
      </div>
    </Dialog>
  );
}
