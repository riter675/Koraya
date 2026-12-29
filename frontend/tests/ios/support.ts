import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

export const PUBLIC_PAGES = ["/", "/personnel", "/entreprise", "/fonctionnalites", "/transparence", "/securite", "/mentions-legales", "/confidentialite", "/conditions", "/login", "/register", "/forgot-password"];
export const ORG_PAGES = ["", "/transactions", "/imports", "/imports/new", "/reconciliation", "/expenses", "/expenses/new", "/budgets", "/reports", "/suppliers", "/sources", "/members", "/audit", "/settings", "/developers"];
export const PERSONAL_PAGES = ["", "/comptes", "/historique", "/analyse", "/profil"];

export function seedPersonal(): { person: { email: string; password: string } } {
  const base = test.info().project.use.baseURL!;
  return JSON.parse(execFileSync(process.execPath, ["tests/integration/seed-personal.mjs", base], { encoding: "utf8", timeout: 200_000 }));
}

/** iPhone 15 insets. WebKit on a computer reports 0 for env(safe-area-inset-*), so the variables that carry them are set. */
export const PORTRAIT = { top: 0, bottom: 34, x: 0 };
export const LANDSCAPE = { top: 0, bottom: 21, x: 59 };
export async function simulateInsets(page: Page, i: { top: number; bottom: number; x: number }) {
  await page.evaluate((v) => {
    const s = document.documentElement.style;
    s.setProperty("--k-safe-top", `${v.top}px`); s.setProperty("--k-safe-bottom", `${v.bottom}px`); s.setProperty("--k-safe-x", `${v.x}px`);
  }, i);
}

/** An iPhone keyboard covers the page without resizing it: only the visual viewport gets shorter. */
export async function simulateKeyboard(page: Page, height: number) {
  await page.evaluate((h) => {
    const v = window.visualViewport!;
    Object.defineProperty(v, "height", { configurable: true, get: () => window.innerHeight - h });
    v.dispatchEvent(new Event("resize"));
  }, height);
}

export async function settled(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(150);
}

/** The page never scrolls sideways, and no field is small enough to make Safari zoom into it. */
export async function expectFits(page: Page, label: string) {
  const r = await page.evaluate(() => {
    const seen = (e: Element) => { const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1; };
    const fields = [...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]), select, textarea")];
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      small: fields.filter(seen).filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.outerHTML.slice(0, 80)),
    };
  });
  expect(r.overflow, `horizontal overflow on ${label}`).toBeLessThanOrEqual(0);
  expect(r.small, `fields under 16 px on ${label}`).toEqual([]);
}

/** Buttons and stand-alone links offer 44 x 44 px, their extended touch area included. */
export async function smallTargets(page: Page, within = "body") {
  return page.evaluate((root) => {
    const out: string[] = [];
    for (const e of document.querySelectorAll(`${root} button, ${root} summary, ${root} a[href], ${root} [role=tab]`)) {
      const b = e.getBoundingClientRect(), s = getComputedStyle(e);
      if (b.width <= 1 || b.height <= 1 || s.visibility === "hidden") continue;
      if (e.tagName === "A" && s.display === "inline") continue; // links inside a sentence (WCAG 2.5.8 exception)
      if (e.closest("tr")) continue; // the whole row is the target
      const after = getComputedStyle(e, "::after"), hit = after.content !== "none" && after.position === "absolute";
      const w = Math.max(b.width, hit ? parseFloat(after.width) || 0 : 0), h = Math.max(b.height, hit ? parseFloat(after.height) || 0 : 0);
      if (h < 43.5 || w < 43.5) out.push(`${(e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 40)} ${Math.round(w)}x${Math.round(h)}`);
    }
    return [...new Set(out)];
  }, within);
}
