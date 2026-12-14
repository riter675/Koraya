import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { expectAccessible, login, watchConsole } from "./helpers";

// KORAYA Personnel against the local docker compose backend (PERSONAL_ENABLED=true there), synthetic data only.
// Each test seeds its own fictional person through the BFF (tests/integration/seed-personal.mjs).
interface PersonalSeed { person: { email: string; password: string }; spaceId?: string }
const seedPersonal = (...args: string[]): PersonalSeed => {
  const base = test.info().project.use.baseURL!;
  return JSON.parse(execFileSync(process.execPath, ["tests/integration/seed-personal.mjs", base, ...args], { encoding: "utf8", timeout: 120_000 }));
};

/** The three phone sizes of the P3 definition of done. */
const PHONES = [{ width: 360, height: 780 }, { width: 393, height: 852 }, { width: 412, height: 915 }];

async function noHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `horizontal overflow on ${label}`).toBeLessThanOrEqual(0);
}

test.describe("Personnel — arrival (P3.1)", () => {
  test("a new person opens the space, creates accounts, declares one balance and lands on the home", async ({ page }) => {
    const problems = watchConsole(page);
    const { person } = seedPersonal("--arrival");
    await page.setViewportSize(PHONES[1]!);
    await login(page, person, "/app/personnel");
    await page.waitForURL("**/app/personnel");

    // Any Personnel URL shows the arrival while there is no account, and no navigation.
    await page.goto("/app/personnel/analyse");
    await expect(page.getByRole("heading", { name: "Tout votre argent, enfin au même endroit." })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Navigation Personnel" })).toHaveCount(0);
    await expectAccessible(page, "arrival / welcome");

    await page.getByRole("button", { name: "Commencer" }).click();
    await expect(page.getByRole("heading", { name: /personne d'autre ne voit/ })).toBeFocused();
    await expectAccessible(page, "arrival / privacy");
    await page.getByRole("button", { name: "Continuer" }).click();
    await expectAccessible(page, "arrival / accounts");
    for (const p of PHONES) { await page.setViewportSize(p); await noHorizontalOverflow(page, `accounts ${p.width}`); }

    await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
    await expect(page.getByRole("heading", { name: "Trois modules : espèces, mobile money, banque." })).toBeVisible();
    await expectAccessible(page, "arrival / ready");

    await page.getByRole("button", { name: "Déclarer mes soldes" }).click();
    await expect(page.getByRole("heading", { name: "Espèces" })).toBeVisible();
    for (const k of ["1", "8", "5", "0", "0"]) await page.getByRole("button", { name: k, exact: true }).click();
    await expect(page.getByLabel("Montant saisi")).toHaveText("18 500 FCFA");
    await expectAccessible(page, "arrival / declare");
    await page.getByRole("button", { name: "Enregistrer ce solde" }).click();
    await expect(page.getByRole("heading", { name: "Mobile money" })).toBeVisible();
    await page.getByRole("button", { name: "Passer ce compte" }).click();
    await page.getByRole("button", { name: "Terminer sans déclarer" }).click();

    // The home shows the backend's estimate: the one declaration, nothing invented for the two other accounts.
    await page.waitForURL((u) => u.pathname === "/app/personnel");
    await expect(page.getByRole("navigation", { name: "Navigation Personnel" })).toBeVisible();
    await expect(page.locator(".ps-display .sr-only")).toHaveText("18 500 FCFA");
    await expect(page.getByText("Déclarations et opérations de 1 compte(s), jamais un solde bancaire vérifié.")).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("an arrival interrupted after the space was opened resumes at the account choice", async ({ page }) => {
    const { person } = seedPersonal("--arrival");
    await login(page, person, "/app/personnel");
    // Open the space through the BFF, as a first attempt that stopped right after would have.
    const opened = await page.evaluate(async () => (await fetch("/bff/api/v1/me/personal-space", {
      method: "POST", headers: { "content-type": "application/json", "x-koraya-csrf": "1" }, body: JSON.stringify({ defaultCurrency: "XOF" }),
    })).status);
    expect([200, 201]).toContain(opened);
    await page.goto("/app/personnel");
    await expect(page.getByRole("heading", { name: "Où est votre argent aujourd'hui ?" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Créer mes comptes" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Devise principale" })).toHaveCount(0);
  });
});

test.describe("Personnel — the P2 fictional ledger", () => {
  test("the home shows the backend's 248 350 FCFA, accessible in light and dark at three phone sizes", async ({ page }) => {
    const problems = watchConsole(page);
    const { person } = seedPersonal();
    await login(page, person, "/app/personnel");
    await page.waitForURL("**/app/personnel");
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const p of PHONES) {
        await page.setViewportSize(p);
        await page.goto("/app/personnel");
        await expect(page.locator(".ps-display .sr-only")).toHaveText("248 350 FCFA");
        await noHorizontalOverflow(page, `home ${scheme} ${p.width}`);
      }
      await expectAccessible(page, `home ${scheme}`);
    }
    expect(problems).toEqual([]);
  });
});
