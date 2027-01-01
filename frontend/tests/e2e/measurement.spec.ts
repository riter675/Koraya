import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { expectAccessible, login, seed, watchConsole } from "./helpers";

// Usage measurement on consent (ADR-0026), end to end. Needs a backend started with PRODUCT_ANALYTICS_ENABLED=true and its key;
// skipped otherwise, since the question is then never asked.

interface Guidance { usageMeasurement: { available: boolean; granted: boolean | null }; usageEvents: { name: string; spaceKind: string; properties: Record<string, string> }[] }
const guidance = (page: Page): Promise<Guidance> => page.evaluate(async () => {
  const r = await fetch("/bff/api/v1/me/data-export");
  if (!r.ok) throw new Error(`data export: ${r.status}`);
  return (await r.json()).guidance;
});
// The choice alone has its own endpoint: the full export is rate limited, as it should be, so it is read only for the events.
const choice = (page: Page): Promise<Guidance["usageMeasurement"]> => page.evaluate(async () => {
  const r = await fetch("/bff/api/v1/me/usage-measurement");
  if (!r.ok) throw new Error(`usage measurement: ${r.status}`);
  return r.json();
});
const names = async (page: Page) => (await guidance(page)).usageEvents.map((e) => e.name);
const SLOW = { timeout: 30_000, intervals: [3_000, 6_000, 10_000] }; // events go through the outbox

test("Entreprise: asked once, accepted, counted, then refused and erased", async ({ page }) => {
  const problems = watchConsole(page);
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  test.skip(!(await choice(page)).available, "usage measurement is off on this backend");

  const question = page.getByRole("region", { name: "Mesure d'utilisation" });
  await expect(question).toBeVisible();
  const accept = question.getByRole("button", { name: "Accepter" });
  const refuse = question.getByRole("button", { name: "Refuser" });
  // Two equal answers, none chosen in advance.
  for (const b of [accept, refuse]) await expect(b).toHaveAttribute("aria-pressed", "false");
  expect(await accept.getAttribute("class")).toBe(await refuse.getAttribute("class"));
  await expectAccessible(page, "overview / measurement question");

  await accept.click();
  await expect(question).toHaveCount(0);
  await page.goto(`/app/${s.orgId}/month-review`);
  await page.getByRole("button", { name: "J'ai revu ce mois" }).click();
  const anyway = page.getByRole("button", { name: "Terminer quand même" });
  await expect(anyway.or(page.getByText(/^Revu par/))).toBeVisible();
  if (await anyway.isVisible()) await anyway.click();
  await expect(page.getByText(/^Revu par/)).toBeVisible();
  let events: Guidance["usageEvents"] = [];
  await expect.poll(async () => (events = (await guidance(page)).usageEvents).map((e) => e.name), SLOW).toEqual(expect.arrayContaining(["measurement_started", "month_review_completed"]));
  // What was counted names neither the person nor the organization.
  expect(JSON.stringify(events)).not.toMatch(new RegExp(`${s.orgId}|${s.owner.email}`));
  await page.getByRole("button", { name: "Rouvrir la revue" }).click();
  await expect(page.getByRole("button", { name: "J'ai revu ce mois" })).toBeVisible();

  await page.goto("/app/rappels");
  await expect(page.getByRole("button", { name: "Accepter" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Refuser" }).click();
  await expect(page.getByRole("button", { name: "Refuser" })).toHaveAttribute("aria-pressed", "true");
  const after = await guidance(page);
  expect(after.usageMeasurement.granted).toBe(false);
  expect(after.usageEvents).toEqual([]);
  // Refused means refused: the overview does not ask again.
  await page.goto(`/app/${s.orgId}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(question).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("Personnel: the arrival goes on without an answer, and an accepted one counts steps only", async ({ page }) => {
  const problems = watchConsole(page);
  const base = test.info().project.use.baseURL!;
  const { person } = JSON.parse(execFileSync(process.execPath, ["tests/integration/seed-personal.mjs", base, "--arrival"], { encoding: "utf8", timeout: 200_000 }));
  await page.setViewportSize({ width: 360, height: 780 });
  await login(page, person, "/app/personnel");
  test.skip(!(await choice(page)).available, "usage measurement is off on this backend");
  await page.getByRole("button", { name: "Commencer" }).click();
  const question = page.getByRole("region", { name: "Mesure d'utilisation" });
  await expect(question).toBeVisible();
  await expect(page.getByRole("button", { name: "Continuer" })).toBeEnabled();
  await expectAccessible(page, "arrival / measurement question");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await question.getByRole("button", { name: "Accepter" }).click();
  await expect(question.getByRole("button", { name: "Accepter" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await page.getByRole("button", { name: "Déclarer mes soldes" }).click();
  await expect(page.getByRole("heading", { name: "Espèces" })).toBeVisible();
  for (const k of ["1", "8", "5", "0", "0"]) await page.getByRole("button", { name: k, exact: true }).click();
  await page.getByRole("button", { name: "Enregistrer ce solde" }).click();
  await expect(page.getByRole("heading", { name: "Mobile money" })).toBeVisible();
  let events: Guidance["usageEvents"] = [];
  await expect.poll(async () => (events = (await guidance(page)).usageEvents).map((e) => e.name), SLOW).toEqual(expect.arrayContaining(["space_created", "account_added", "balance_declared"]));
  expect(JSON.stringify(events)).not.toContain("18500");

  await page.goto("/app/personnel/profil");
  await page.getByRole("button", { name: "Mesure d'utilisation" }).click();
  await page.getByRole("button", { name: "Refuser" }).click();
  await expect(page.getByRole("button", { name: "Refuser" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => names(page), SLOW).toEqual([]);
  expect(problems).toEqual([]);
});
