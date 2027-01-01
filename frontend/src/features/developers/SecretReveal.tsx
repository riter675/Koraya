"use client";
import { Check, Copy, TriangleAlert } from "lucide-react";
import { useCopy } from "@/lib/useCopy";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";

/**
 * Shows a secret exactly once. It lives only in this component's props (never in the query cache, storage or URL)
 * and disappears when the dialog closes.
 */
export function SecretReveal({ secret, title, onClose }: { secret: string | null; title: string; onClose: () => void }) {
  const { state, copy } = useCopy();
  const copied = state === "copied";
  return (
    <Dialog open={secret !== null} onClose={onClose} title={title}
      footer={<Button onClick={onClose}>J&apos;ai enregistré le secret</Button>}>
      <div className="flex flex-col gap-3">
        <p className="flex gap-2 rounded-sm bg-warning-soft px-3 py-2 text-sm text-warning"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />Ce secret ne sera plus jamais affiché. Conservez-le dans un coffre-fort de secrets, jamais dans le code source.</p>
        <div className="flex items-stretch gap-2">
          <code className="min-w-0 flex-1 rounded-sm border border-line bg-canvas px-3 py-2 font-mono text-xs break-all select-all" aria-label="Secret">{secret}</code>
          <Button variant="secondary" aria-label="Copier le secret" onClick={() => { if (secret) void copy(secret); }}>
            {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
          </Button>
        </div>
        <p role="status" className="text-xs text-muted">{copied ? "Copié dans le presse-papiers." : state === "failed" ? "Copie impossible : sélectionnez le secret et copiez-le à la main." : ""}</p>
      </div>
    </Dialog>
  );
}
