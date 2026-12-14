import type { Module } from "../present";

/** The small isometric pocket of an account type (its colour, never a figure). */
export function PocketGlyph({ module, size = 24 }: { module: Module; size?: number }) {
  return (
    <svg className="ps-pocket" data-module={module} viewBox="0 0 24 28" width={size} height={(size * 28) / 24} aria-hidden focusable="false">
      <polygon points="12,0 24,7 12,14 0,7" fill="currentColor" />
      <polygon points="0,7 12,14 12,28 0,21" fill="currentColor" fillOpacity=".55" />
      <polygon points="12,14 24,7 24,21 12,28" fill="currentColor" fillOpacity=".8" />
    </svg>
  );
}
