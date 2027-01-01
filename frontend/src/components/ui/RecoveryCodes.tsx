"use client";
import { Check, Copy, Download } from "lucide-react";
import { useCopy } from "@/lib/useCopy";
import { Button } from "./Button";

/** Saves text made in the page (never sent anywhere) as a file. */
export function saveText(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One-time recovery codes: shown once, so copying must say whether it worked and a file is the fallback. */
export function RecoveryCodes({ codes }: { codes: string[] }) {
  const { state, copy } = useCopy();
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="rounded-sm bg-warning-soft px-3 py-2 text-sm text-warning">
        Conservez ces codes hors ligne. Ils ne seront plus affichés. Chaque code permet une connexion si vous perdez votre téléphone.
      </p>
      <ul className="grid grid-cols-2 gap-2 k-panel p-4 font-mono text-sm sm:grid-cols-3">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => void copy(codes.join("\n"))}>
          {state === "copied" ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}{state === "copied" ? "Codes copiés" : "Copier les codes"}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => saveText(codes.join("\n"), "koraya-codes-de-recuperation.txt")}>
          <Download aria-hidden className="size-4" />Télécharger les codes
        </Button>
      </div>
      <p role="status" className="text-xs text-danger">{state === "failed" ? "Copie impossible : téléchargez les codes ou recopiez-les." : ""}</p>
    </div>
  );
}
