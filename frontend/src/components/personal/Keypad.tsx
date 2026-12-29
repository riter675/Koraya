"use client";
import { Delete } from "lucide-react";
import { minorDigits } from "@/lib/formatting/money";
import { pressKey, type KeypadKey } from "@/features/personal/money";

/**
 * In-app numeric keypad (3 × 4, keys 56 high). Keys are named by their visible text (WCAG 2.5.3, so voice control can
 * say « 000 »); only the symbol keys get a spoken name. It edits the typed text only; [pressKey] enforces the currency's
 * decimals and the backend's maximum. A physical keyboard works too (digits, comma, Backspace).
 */
export function Keypad({ value, currency, onChange }: { value: string; currency: string; onChange: (next: string) => void }) {
  const decimals = minorDigits(currency) > 0;
  const keys: KeypadKey[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", decimals ? "," : "000", "0", "back"];
  const press = (k: KeypadKey) => {
    const next = pressKey(value, k, currency);
    if (next !== value) {
      onChange(next);
      // A short tick where the platform offers it (Android browsers); iOS Safari has none, by design.
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(8);
    }
  };
  return (
    <div
      className="ps-keypad"
      role="group"
      aria-label="Clavier numérique"
      onKeyDown={(e) => {
        const k = e.key === "Backspace" ? "back" : e.key === "." ? "," : e.key;
        if ((/^\d$/.test(k) || k === "," || k === "back") && !(k === "," && !decimals)) {
          e.preventDefault();
          press(k as KeypadKey);
        }
      }}
    >
      {keys.map((k) => (
        <button key={k} type="button" className="ps-key" onClick={() => press(k)} aria-label={k === "back" ? "Effacer le dernier chiffre" : k === "," ? "Virgule" : undefined}>
          {k === "back" ? <Delete aria-hidden size={24} /> : k}
        </button>
      ))}
    </div>
  );
}
