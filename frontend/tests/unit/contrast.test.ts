import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { THEMES } from "@/lib/theme";

/** Text 4.5:1 and controls 3:1 (WCAG 1.4.3, 1.4.11), computed from the real stylesheets for every theme. */
type Vars = Record<string, string>;
const read = (p: string) => readFileSync(p, "utf8");
const parse = (css: string, prefix: string): Vars =>
  Object.fromEntries([...css.matchAll(new RegExp(`--${prefix}([a-z-]+):\\s*(#[0-9a-f]{6})\\b`, "gi"))].map((m) => [m[1]!, m[2]!]));
const block = (css: string, selector: string) => {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`missing block ${selector}`);
  return css.slice(at, css.indexOf("}", at));
};
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

function failures(v: Vars, pairs: [string, string[], number][]) {
  return pairs.flatMap(([fg, grounds, min]) => grounds.flatMap((bg) => {
    if (!v[fg] || !v[bg]) return [`${fg} or ${bg} is not defined`];
    const r = ratio(v[fg], v[bg]);
    return r < min ? [`${fg} on ${bg}: ${r.toFixed(2)} < ${min}`] : [];
  }));
}

const GROUNDS = ["canvas", "surface", "ivory"];
const BUSINESS: [string, string[], number][] = [
  ["ink", GROUNDS, 4.5], ["navy", GROUNDS, 4.5], ["muted", GROUNDS, 4.5], ["link", GROUNDS, 4.5], ["gold-ink", ["canvas", "surface"], 4.5],
  ["on-forest", ["forest", "forest-hover"], 4.5], ["on-strong", ["strong"], 4.5],
  ...["success", "warning", "danger", "info", "pending", "neutral"].map((s): [string, string[], number] => [s, ["surface", `${s}-soft`], 4.5]),
  ["shell-ink", ["shell", "shell-hover"], 4.5], ["shell-muted", ["shell", "shell-hover"], 4.5], ["shell-active-ink", ["shell-active"], 4.5],
  ["on-hero", ["hero"], 4.5], ["hero-muted", ["hero"], 4.5], ["hero-accent", ["hero"], 4.5],
  ["field", ["canvas", "surface"], 3], ["focus", GROUNDS, 3], ["shell-focus", ["shell"], 3], ["chart-in", ["surface"], 3], ["chart-out", ["surface"], 3],
];

describe("contrast of the Entreprise themes", () => {
  const css = read("src/app/themes.css");
  it.each(THEMES.map((t) => t.id))("%s", (id) => {
    expect(failures(parse(block(css, `[data-theme="${id}"]`), "color-"), BUSINESS)).toEqual([]);
  });
});

const PS_GROUNDS = ["ground", "surface", "raised"];
const PERSONAL: [string, string[], number][] = [
  ["ink", PS_GROUNDS, 4.5], ["muted", PS_GROUNDS, 4.5], ["accent-text", PS_GROUNDS, 4.5], ["income", PS_GROUNDS, 4.5], ["danger", PS_GROUNDS, 4.5],
  ["story-text", ["ground", "surface"], 4.5], ["on-action", ["action", "action-hover"], 4.5], ["on-danger", ["danger"], 4.5],
  ["boundary", ["ground", "surface"], 3], ["focus", PS_GROUNDS, 3], ["chart-in", ["ground", "surface"], 3], ["chart-out", ["ground", "surface"], 3],
];

describe("contrast of the Personnel themes", () => {
  const css = read("src/app/app/personnel/personal.css");
  const light = parse(block(css, '[data-space="personal"]'), "ps-");
  const dark = { ...light, ...parse(block(css, '[data-space="personal"][data-personal-theme="dark"]'), "ps-") };
  it("light", () => expect(failures(light, PERSONAL)).toEqual([]));
  it("dark", () => expect(failures(dark, PERSONAL)).toEqual([]));
  it("auto uses the same dark values", () => {
    const at = css.indexOf('[data-space="personal"][data-personal-theme="auto"] {');
    expect({ ...light, ...parse(css.slice(at, css.indexOf("}", at)), "ps-") }).toEqual(dark);
  });
});

/**
 * Frosted glass: the text is checked over every solid colour that can sit behind it, unblurred, which is harsher than
 * reality. The share of the theme's own colour is read from globals.css, so lowering it too far fails here.
 */
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (top: string, share: number, under: string) =>
  `#${rgb(top).map((c, i) => Math.round(c * share + rgb(under)[i]! * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
const globals = read("src/app/globals.css");
const share = (name: string) => Number(new RegExp(`--glass-${name}-solid: (\\d+)%`).exec(globals)![1]) / 100;

function glass(v: Vars, ground: string, alpha: number, behind: string[], text: [string, number, number][]) {
  return behind.flatMap((b) => {
    const bg = mix(v[ground]!, alpha, v[b]!);
    return text.flatMap(([fg, strength, min]) => {
      const r = ratio(mix(v[fg]!, strength, bg), bg);
      return r < min ? [`${fg} on ${ground} glass over ${b}: ${r.toFixed(2)} < ${min}`] : [];
    });
  });
}

describe("contrast of the frosted surfaces", () => {
  const css = read("src/app/themes.css");
  it.each(THEMES.map((t) => t.id))("Entreprise %s", (id) => {
    const v = parse(block(css, `[data-theme="${id}"]`), "color-");
    const solid = id === "contraste" ? 1 : null;
    expect([
      ...glass(v, "canvas", solid ?? share("bar"), ["canvas", "surface", "ink", "hero", "forest"], [["navy", 1, 4.5], ["navy", 0.85, 4.5]]),
      ...glass(v, "surface", solid ?? share("float"), ["canvas", "surface", "ink", "hero", "forest"], [["ink", 1, 4.5], ["muted", 1, 4.5], ["danger", 1, 4.5], ["link", 1, 4.5], ["focus", 1, 3]]),
      ...glass(v, "shell", solid ?? share("float"), ["canvas", "surface", "ink", "hero", "forest"], [["shell-ink", 1, 4.5]]),
    ]).toEqual([]);
  });
  const personal = read("src/app/app/personnel/personal.css");
  const light = parse(block(personal, '[data-space="personal"]'), "ps-");
  it.each([["light", light], ["dark", { ...light, ...parse(block(personal, '[data-space="personal"][data-personal-theme="dark"]'), "ps-") }]] as const)("Personnel %s", (_, v) => {
    const behind = ["ground", "surface", "ink", "hero", "action"];
    expect([...glass(v, "ground", share("bar"), behind, [["ink", 1, 4.5], ["ink", 0.85, 4.5]]), ...glass(v, "surface", share("float"), behind, [["ink", 1, 4.5]])]).toEqual([]);
  });
});
