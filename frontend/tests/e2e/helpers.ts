import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

export interface Seed { orgId: string; owner: { email: string; password: string }; approver: { email: string; password: string }; expenseId: string }
export const seed = (): Seed => JSON.parse(readFileSync("test-results/seed.json", "utf8"));

export async function login(page: Page, who: { email: string; password: string }, next?: string, opts: { tour?: boolean } = {}) {
  // The first-visit tour invitation is tested on its own; elsewhere it is marked as seen so it never covers a control.
  if (!opts.tour) {
    const base = test.info().project.use.baseURL ?? "http://localhost:3100";
    await page.context().addCookies([{ name: "koraya-tour", value: "done", url: base }]);
  }
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByLabel("Adresse e-mail").fill(who.email);
  await page.getByLabel("Mot de passe").fill(who.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL((u) => u.pathname.startsWith("/app"));
}

/** WCAG 2.0/2.1/2.2 A and AA rules; any violation fails, with its rule id and targets in the message. */
export async function expectAccessible(page: Page, label: string) {
  // Data first: blocks that mount when their query resolves play their own entrance, so wait for the network to settle.
  await page.waitForLoadState("networkidle");
  // Then let entrance animations finish: mid-fade text would be measured at partial opacity (looping loaders and scroll-driven effects excepted).
  await page.waitForFunction(() => document.getAnimations().every((x) => x.playState !== "running" || x.timeline !== document.timeline || x.effect?.getTiming().iterations === Infinity));
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const summary = r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(summary, `axe violations on ${label}`).toEqual([]);
}

/** Collects CSP violations and uncaught errors for the page's lifetime. */
export function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => { if (m.type() === "error" && /Content Security Policy|Uncaught/i.test(m.text())) problems.push(m.text().slice(0, 200)); });
  // WebKit reports a request of the page's own origin that a navigation cancelled as an « access control » error;
  // cross-origin rules never apply to that origin, so only that message, for that origin, is left out.
  const cancelled = /^\/localhost:\d+\/\S* due to access control checks\.$/;
  page.on("pageerror", (e) => { if (!cancelled.test(e.message)) problems.push(`pageerror: ${e.message.slice(0, 200)}`); });
  return problems;
}

/** Chooses an action in the contextual menu of a row or card. */
export async function chooseAction(scope: Page | Locator, thing: string, action: string) {
  await scope.getByRole("button", { name: `Actions pour ${thing}`, exact: true }).click();
  await scope.getByRole("menuitem", { name: action }).click();
}
