import { expect, test } from "@playwright/test";
import { expectAccessible, login, seed } from "./helpers";

/** No page may scroll sideways on a phone; wide tables scroll inside their own container. */
async function noHorizontalOverflow(page: import("@playwright/test").Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `horizontal overflow on ${label}`).toBeLessThanOrEqual(0);
}

test("public and auth pages fit a phone", async ({ page }) => {
  for (const path of ["/", "/personnel", "/entreprise", "/fonctionnalites", "/transparence", "/securite", "/mentions-legales", "/confidentialite", "/conditions", "/login", "/register"]) {
    await page.goto(path);
    await noHorizontalOverflow(page, path);
  }
});

test("workspace pages fit a phone", async ({ page }) => {
  test.setTimeout(150_000); // fourteen pages, each with its accessibility check
  const s = seed();
  await login(page, s.owner);
  for (const path of ["", "/reconciliation", "/expenses", "/reports", "/transactions", "/budgets", "/imports", "/imports/new", "/sources", "/suppliers", "/expenses/new", "/members", "/settings", "/audit"]) {
    await page.goto(`/app/${s.orgId}${path}`);
    await page.waitForLoadState("networkidle");
    await noHorizontalOverflow(page, path || "overview");
    await expectAccessible(page, `phone ${path || "overview"}`);
  }
  await page.getByRole("button", { name: "Ouvrir la navigation" }).click();
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
});
