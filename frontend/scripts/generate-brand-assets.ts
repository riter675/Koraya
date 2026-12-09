// Generates the static brand files from the single geometry source. Run: node scripts/generate-brand-assets.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { cubeSvg } from "../src/components/brand/cube-geometry.ts";

const out = new URL("../public/brand/", import.meta.url);
mkdirSync(out, { recursive: true });
const files: Record<string, string> = {
  "symbol-color.svg": cubeSvg("color"),
  "symbol-on-dark.svg": cubeSvg("onDark"),
  "symbol-mono-dark.svg": cubeSvg("monoDark"),
  "symbol-mono-light.svg": cubeSvg("monoLight"),
  "app-icon.svg": cubeSvg("onDark", { background: "#0B1F33", padding: 22 }),
};
for (const [name, svg] of Object.entries(files)) writeFileSync(new URL(name, out), svg + "\n");
// Favicon: the app icon geometry, served by Next from src/app/icon.svg.
writeFileSync(new URL("../src/app/icon.svg", import.meta.url), cubeSvg("onDark", { background: "#0B1F33", padding: 18 }) + "\n");
console.log("brand assets written:", Object.keys(files).join(", "), "+ src/app/icon.svg");
