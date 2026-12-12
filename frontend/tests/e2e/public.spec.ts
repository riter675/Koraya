import { expect, test } from "@playwright/test";
import { expectAccessible, watchConsole } from "./helpers";

test("public home states the product's limits and is accessible", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("enfin d'accord");
  // The perimeter stays visible on the page, in plain words.
  await expect(page.getByText("KORAYA n'exécute aucun paiement et ne détient aucun fonds.")).toBeVisible();
  await expect(page.getByText("KORAYA ne se connecte pas directement à votre banque.")).toBeVisible();
  await expect(page.getByText("Exemple illustratif, données fictives")).toBeVisible();
  // The journey follows one transaction through the four steps, in order.
  const journey = page.getByRole("region", { name: "Une ligne de relevé, de l'import à vos rapports." }).getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3 }) });
  await expect(journey.getByRole("heading", { level: 3 })).toHaveText(["Importer", "Rapprocher", "Valider", "Piloter"]);
  // The globe is present behind the statement, faint, and hidden from assistive technology.
  const globe = page.locator("svg.k-globe");
  await expect(globe).toHaveAttribute("aria-hidden", "true");
  expect(Number(await globe.evaluate((e) => getComputedStyle(e).opacity))).toBeLessThan(0.6);
  await expectAccessible(page, "/");
  expect(problems).toEqual([]);
});

test("technical security details live on their own page, linked from the home", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Détails techniques pour votre équipe informatique" }).click();
  await expect(page).toHaveURL(/\/securite$/);
  await expect(page.getByRole("heading", { level: 1, name: "Détails techniques" })).toBeVisible();
  await expect(page.getByText(/Double authentification par application \(TOTP\)/)).toBeVisible();
  await expectAccessible(page, "/securite");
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
