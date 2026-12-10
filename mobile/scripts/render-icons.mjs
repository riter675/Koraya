// Renders the app icons from the official brand SVGs (frontend/public/brand). The mark itself is never redrawn:
// each PNG is one of those files placed on the canvas each platform expects. Uses the frontend's Playwright.
// Run from mobile/: node scripts/render-icons.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const brand = path.resolve(root, "../frontend/public/brand");
const { chromium } = createRequire(path.resolve(root, "../frontend/package.json"))("@playwright/test");
const svg = (name) => readFileSync(path.join(brand, name), "utf8");

const NAVY = "#0B1720";
const icons = [
  // iOS/store icon: opaque, full bleed (the platform applies its own mask).
  { file: "icon.png", size: 1024, bg: NAVY, mark: "symbol-on-dark.svg", scale: 0.6 },
  // Android adaptive foreground: transparent, mark inside the 66% safe zone.
  { file: "android-icon-foreground.png", size: 1024, bg: "transparent", mark: "symbol-on-dark.svg", scale: 0.42 },
  { file: "android-icon-monochrome.png", size: 1024, bg: "transparent", mark: "symbol-mono-light.svg", scale: 0.42 },
  { file: "splash-icon.png", size: 512, bg: "transparent", mark: "symbol-on-dark.svg", scale: 0.9 },
  // Android status bar: white silhouette on transparent.
  { file: "notification-icon.png", size: 96, bg: "transparent", mark: "symbol-mono-light.svg", scale: 0.8 },
  { file: "favicon.png", size: 48, bg: NAVY, mark: "symbol-on-dark.svg", scale: 0.7 },
];

const browser = await chromium.launch({ channel: "chrome" });
for (const i of icons) {
  const page = await browser.newPage({ viewport: { width: i.size, height: i.size } });
  const box = Math.round(i.size * i.scale);
  await page.setContent(`<html><body style="margin:0;width:${i.size}px;height:${i.size}px;display:grid;place-items:center;background:${i.bg}">
    <div style="width:${box}px;height:${box}px">${svg(i.mark).replace("<svg ", '<svg width="100%" height="100%" ')}</div></body></html>`);
  await page.screenshot({ path: path.join(root, "assets", i.file), omitBackground: i.bg === "transparent" });
  await page.close();
}
await browser.close();
console.log("icons rendered:", icons.map((i) => i.file).join(", "));
