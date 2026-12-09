/**
 * The Modular Cube — single source of the KORAYA symbol geometry (brand guidelines §02).
 *
 * A 2×2×2 cube built from three modules separated by channels, in one isometric projection (30°):
 *   1. a column (full height, left),
 *   2. a slab (bottom, right),
 *   3. the expansion module (on the slab, back), whose top face carries the accent.
 * The front-top quadrant stays empty: the negative space reads as "room for a new module".
 * Everything that draws the symbol (React component, static SVG files, favicon, app icon) uses these polygons.
 */

export type FaceKind = "top" | "left" | "right";
export interface Face {
  kind: FaceKind;
  /** Module index (0 column, 1 slab, 2 expansion). */
  module: number;
  points: ReadonlyArray<readonly [number, number]>;
}

const COS30 = Math.cos(Math.PI / 6);
const SIN30 = 0.5;
/** Channel between modules, in cube units (the cube is 2 units wide). */
export const CHANNEL = 0.14;

type Box = readonly [x: number, y: number, z: number, sx: number, sy: number, sz: number];
const h = CHANNEL / 2;
const MODULES: readonly Box[] = [
  [0, 0, 0, 1 - h, 2, 2],             // column
  [1 + h, 0, 0, 1 - h, 2, 1 - h],     // slab
  [1 + h, 0, 1 + h, 1 - h, 1 - h, 1 - h], // expansion module
];

const project = (x: number, y: number, z: number): [number, number] => [(x - y) * COS30, (x + y) * SIN30 - z];

function computeFaces(): Face[] {
  // Painter's order: the viewer looks from +x,+y,+z, so modules with a smaller centre sum are drawn first.
  const order = MODULES.map((b, i) => ({ b, i })).sort(
    (a, c) => a.b[0] + a.b[3] / 2 + a.b[1] + a.b[4] / 2 + a.b[2] + a.b[5] / 2 - (c.b[0] + c.b[3] / 2 + c.b[1] + c.b[4] / 2 + c.b[2] + c.b[5] / 2),
  );
  const faces: Face[] = [];
  for (const { b: [x, y, z, sx, sy, sz], i } of order) {
    const v = (dx: number, dy: number, dz: number) => project(x + dx * sx, y + dy * sy, z + dz * sz);
    faces.push({ kind: "top", module: i, points: [v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1)] });
    faces.push({ kind: "right", module: i, points: [v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), v(1, 0, 1)] });
    faces.push({ kind: "left", module: i, points: [v(0, 1, 0), v(1, 1, 0), v(1, 1, 1), v(0, 1, 1)] });
  }
  return faces;
}

const RAW = computeFaces();
const xs = RAW.flatMap((f) => f.points.map((p) => p[0]));
const ys = RAW.flatMap((f) => f.points.map((p) => p[1]));
const minX = Math.min(...xs);
const minY = Math.min(...ys);
/** Scale so the symbol is 100 units wide; coordinates rounded for compact, stable SVG output. */
const SCALE = 100 / (Math.max(...xs) - minX);
const round = (n: number) => Math.round(n * 100) / 100;

export const CUBE_FACES: readonly Face[] = RAW.map((f) => ({
  ...f,
  points: f.points.map(([px, py]) => [round((px - minX) * SCALE), round((py - minY) * SCALE)] as const),
}));
export const CUBE_VIEWBOX = { width: 100, height: round((Math.max(...ys) - minY) * SCALE) };
export const EXPANSION_MODULE = 2;

export type CubeTheme = "color" | "onDark" | "monoDark" | "monoLight";

/** Face colours per theme. Mono themes stay single-hue and keep the faces apart with opacity steps. */
export const CUBE_PALETTES: Record<CubeTheme, { top: string; left: string; right: string; accent: string; opacity?: Record<FaceKind, number> }> = {
  // Official palette (2026-12 identity): navy and forest volumes, sand top, the expansion module in champagne.
  color: { top: "#D9CBB5", left: "#0B1720", right: "#174B3B", accent: "#C7A46A" },
  onDark: { top: "#F1EBDD", left: "#D9CBB5", right: "#8E9A93", accent: "#C7A46A" },
  monoDark: { top: "#0B1720", left: "#0B1720", right: "#0B1720", accent: "#0B1720", opacity: { top: 0.35, left: 1, right: 0.7 } },
  monoLight: { top: "#FFFFFF", left: "#FFFFFF", right: "#FFFFFF", accent: "#FFFFFF", opacity: { top: 1, left: 0.55, right: 0.8 } },
};

export function faceFill(face: Face, theme: CubeTheme): { fill: string; opacity: number } {
  const p = CUBE_PALETTES[theme];
  const accent = face.kind === "top" && face.module === EXPANSION_MODULE;
  return { fill: accent ? p.accent : p[face.kind], opacity: p.opacity?.[face.kind] ?? 1 };
}

export function pointsAttr(face: Face): string {
  return face.points.map(([x, y]) => `${x},${y}`).join(" ");
}

/** Standalone SVG markup (static assets, favicon). */
export function cubeSvg(theme: CubeTheme, opts: { size?: number; background?: string; padding?: number } = {}): string {
  const pad = opts.padding ?? 0;
  const w = CUBE_VIEWBOX.width + pad * 2;
  const hgt = CUBE_VIEWBOX.height + pad * 2;
  const side = Math.max(w, hgt);
  const ox = (side - CUBE_VIEWBOX.width) / 2;
  const oy = (side - CUBE_VIEWBOX.height) / 2;
  const bg = opts.background ? `<rect width="${side}" height="${side}" rx="${side * 0.18}" fill="${opts.background}"/>` : "";
  const polys = CUBE_FACES.map((f) => {
    const { fill, opacity } = faceFill(f, theme);
    return `<polygon points="${pointsAttr(f)}" fill="${fill}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ""}/>`;
  }).join("");
  const size = opts.size ? ` width="${opts.size}" height="${opts.size}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}"${size} role="img" aria-label="KORAYA">${bg}<g transform="translate(${round(ox)} ${round(oy)})">${polys}</g></svg>`;
}
