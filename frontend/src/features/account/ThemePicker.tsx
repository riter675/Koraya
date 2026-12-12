"use client";
import { Check, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { cx } from "@/lib/cx";
import { applyTheme, THEMES, type ThemeId } from "@/lib/theme";

/**
 * Theme choice with a live preview: each card renders a miniature workspace inside its own data-theme, so what you
 * see is drawn with that theme's real tokens. Native radio inputs carry keyboard use (arrow keys) and the state.
 */
export function ThemePicker({ initial }: { initial: ThemeId }) {
  const notify = useToast();
  const [current, setCurrent] = useState<ThemeId>(initial);

  function choose(id: ThemeId) {
    setCurrent(id);
    applyTheme(id);
    notify({ kind: "success", text: `Thème « ${THEMES.find((t) => t.id === id)?.name} » appliqué sur cet appareil.` });
  }

  return (
    <fieldset>
      <legend className="sr-only">Thème de l&apos;interface</legend>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {THEMES.map((t) => {
          const selected = t.id === current;
          return (
            <label key={t.id}
              className={cx("group relative flex cursor-pointer flex-col overflow-hidden rounded-lg border bg-surface transition-[border-color,box-shadow] duration-[var(--duration-micro)]",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest",
                selected ? "border-forest shadow-[0_0_0_1px_var(--color-forest)]" : "border-line hover:border-field")}>
              <input type="radio" name="theme" value={t.id} checked={selected} onChange={() => choose(t.id)} className="sr-only" />
              <ThemePreview id={t.id} />
              <span className="flex items-start justify-between gap-3 border-t border-line px-4 py-3">
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                    {t.mode === "dark" ? <Moon aria-hidden className="size-3.5 text-muted" /> : <Sun aria-hidden className="size-3.5 text-muted" />}
                    {t.name}
                    <span className="sr-only">{t.mode === "dark" ? ", sombre" : ", clair"}</span>
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">{t.description}</span>
                </span>
                <span aria-hidden className={cx("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                  selected ? "border-forest bg-forest text-on-forest" : "border-field")}>
                  {selected ? <Check className="size-3" /> : null}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-muted">Le choix est mémorisé sur cet appareil. Les couleurs d&apos;état (validé, attention, erreur) gardent le même sens dans tous les thèmes.</p>
    </fieldset>
  );
}

/** A miniature workspace drawn with the theme's own tokens. Decorative: the name and description say it in words. */
function ThemePreview({ id }: { id: ThemeId }) {
  return (
    <span aria-hidden data-theme={id} className="flex h-28 bg-canvas">
      <span className="flex w-10 flex-col gap-1.5 border-r border-shell-edge/25 bg-shell px-2 py-3">
        <span className="h-1 w-5 rounded-full bg-shell-marker" />
        <span className="h-1 w-6 rounded-full bg-shell-muted/40" />
        <span className="h-1 w-4 rounded-full bg-shell-muted/40" />
        <span className="h-1 w-5 rounded-full bg-shell-muted/40" />
      </span>
      <span className="flex flex-1 flex-col gap-2 p-3">
        <span className="h-2 w-20 rounded-full bg-navy" />
        <span className="h-1.5 w-28 rounded-full bg-muted/60" />
        <span className="mt-auto flex items-end justify-between gap-2 rounded-md border border-line bg-surface p-2 shadow-raised">
          <span className="flex gap-1">
            <span className="size-2 rounded-full bg-success" />
            <span className="size-2 rounded-full bg-warning" />
            <span className="size-2 rounded-full bg-danger" />
          </span>
          <span className="h-4 w-12 rounded-xs bg-forest" />
        </span>
      </span>
    </span>
  );
}
