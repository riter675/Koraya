import { expect, test } from "@playwright/test";
import { expectAccessible, watchConsole } from "./helpers";

test("public home states the product's limits and is accessible", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("D'où vient ce chiffre ?");
  await expect(page.getByText("N'exécute aucun paiement et ne détient aucun fonds.")).toBeVisible();
  await expect(page.getByText("Vos relevés, vos livres et vos dépenses, enfin d'accord.")).toBeVisible();
  // The three provenance marks are named, and the example is announced as fictional.
  for (const mark of ["Importé", "Déclaré", "Estimé"]) await expect(page.getByRole("heading", { level: 3, name: mark })).toBeVisible();
  await expect(page.getByText("Ce n'est jamais un solde certifié.")).toBeVisible();
  await expect(page.getByText("Compte d'exemple, chiffres fictifs")).toBeVisible();
  await expect(page.getByText("Extraits d'interface simplifiés, données fictives.")).toBeVisible();
  // Photographs: explicit dimensions (no layout shift), a description, and lazy below the first screen.
  const photo = page.getByRole("img", { name: /couturière travaille/ });
  await expect(photo).toHaveAttribute("loading", "lazy");
  await expect(photo).toHaveAttribute("width", "1600");
  const photos = page.locator("main img[src^='/photos/']");
  await expect(photos).toHaveCount(4);
  for (const img of await photos.all()) {
    expect(await img.getAttribute("alt")).toBeTruthy();
    expect(Number(await img.getAttribute("height"))).toBeGreaterThan(0);
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);
  }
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
