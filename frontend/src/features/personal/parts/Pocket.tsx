import type { Module } from "../present";

/** The coloured bar of an account kind, always next to its name (never a figure, never colour alone). */
export function PocketGlyph({ module }: { module: Module }) {
  return <span className="ps-pocket" data-module={module} aria-hidden />;
}
