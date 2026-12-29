import { test } from "@playwright/test";
import { login, seed } from "../e2e/helpers";
import { expectFits, ORG_PAGES, PERSONAL_PAGES, PUBLIC_PAGES, seedPersonal, settled } from "./support";

// Runs at the three iPhone sizes (compact 320, standard 393, large 440).
test("public and sign-in pages fit, without zoom on focus", async ({ page }) => {
  for (const path of PUBLIC_PAGES) { await page.goto(path); await settled(page); await expectFits(page, path); }
});

test("Entreprise pages fit, without zoom on focus", async ({ page }) => {
  test.setTimeout(120_000);
  const s = seed();
  await login(page, s.owner);
  for (const path of [...ORG_PAGES.map((p) => `/app/${s.orgId}${p}`), "/app/account", "/app/help", "/app/organizations/new"]) {
    await page.goto(path); await settled(page); await expectFits(page, path);
  }
});

test("Personnel pages and the add sheet fit, without zoom on focus", async ({ page }) => {
  test.setTimeout(240_000);
  const { person } = seedPersonal();
  await login(page, person, "/app/personnel");
  for (const path of PERSONAL_PAGES) { await page.goto(`/app/personnel${path}`); await settled(page); await expectFits(page, `personnel${path}`); }
  await page.goto("/app/personnel");
  await page.getByRole("button", { name: "Ajouter une opération" }).click();
  await expectFits(page, "personnel / add sheet");
});
