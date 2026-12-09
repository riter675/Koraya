import { expect, test } from "@playwright/test";
import { expectAccessible, watchConsole } from "./helpers";

test("public home states the product's limits and is accessible", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("enfin d'accord");
  await expect(page.getByText("N'exécute aucun paiement et ne détient aucun fonds.")).toBeVisible();
  await expect(page.getByText("Exemple illustratif — données fictives")).toBeVisible();
  await expectAccessible(page, "/");
  expect(problems).toEqual([]);
});

test("account closure notice", async ({ page }) => {
  await page.goto("/?account=closed");
  await expect(page.getByRole("status").filter({ hasText: "Votre compte a été fermé" })).toBeVisible();
});

for (const path of ["/login", "/register", "/forgot-password"]) {
  test(`auth page ${path} is accessible`, async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto(path);
    await expectAccessible(page, path);
    expect(problems).toEqual([]);
  });
}

test("workspace requires a session", async ({ page }) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login\?next=%2Fapp/);
});
