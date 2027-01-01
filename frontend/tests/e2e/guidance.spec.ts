import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { expectAccessible, login, seed, watchConsole } from "./helpers";

// Product intelligence (ADR-0026) against the real backend, synthetic data only.

test("the second statement of an account reuses its columns, and says so", async ({ page }) => {
  const problems = watchConsole(page);
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}/imports/new`);
  const account = page.getByLabel(/^Compte/);
  await expect(account.locator("option")).not.toHaveCount(1);
  await account.selectOption({ index: 1 });
  const file = (name: string, header: string, ref: string) => ({ name, mimeType: "text/csv", buffer: Buffer.from(`${header}\n07/10/2026;Client fictif;1500;${ref}\n`) });
  // Headers the guess does not know: only the memory can fill them in.
  const header = "Jour;Texte;Somme;Piece";
  const ref = Date.now().toString(36);
  await page.locator("#import-file").setInputFiles(file("octobre.csv", header, `${ref}-1`));
  await expect(page.getByLabel(/^Date d'opération/)).toHaveValue("");
  await page.getByLabel(/^Date d'opération/).selectOption("Jour");
  await page.getByLabel(/^Libellé/).selectOption("Texte");
  await page.getByLabel(/^Montant signé/).selectOption("Somme");
  await page.getByLabel("Format des dates").selectOption("dd/MM/yyyy");
  await page.getByRole("button", { name: "Lancer l'import" }).click();
  await page.waitForURL(/\/imports\/[0-9a-f-]{36}$/);
  // Only a processed import offers this link ("Terminé" is also a label of the page, there from the start).
  await expect(page.getByRole("link", { name: "Voir les transactions importées" })).toBeVisible({ timeout: 30_000 });

  // Through the application's own links: an answer cached before the import finished must not be reused.
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Imports", exact: true }).click();
  await page.getByRole("link", { name: "Importer un relevé" }).first().click();
  await page.waitForURL(/\/imports\/new$/);
  await expect(account.locator("option")).not.toHaveCount(1);
  await account.selectOption({ index: 1 });
  await page.locator("#import-file").setInputFiles(file("novembre.csv", header, `${ref}-2`));
  await expect(page.getByText(/Colonnes reprises du dernier import/)).toBeVisible();
  await expect(page.getByLabel(/^Date d'opération/)).toHaveValue("Jour");
  await expect(page.getByLabel(/^Montant signé/)).toHaveValue("Somme");
  await expect(page.getByLabel("Format des dates")).toHaveValue("dd/MM/yyyy");
  await expectAccessible(page, "import / reused columns");
  // Another file shape: nothing is half-applied.
  await page.locator("#import-file").setInputFiles(file("autre.csv", "Date;Libelle;Montant;Ref", `${ref}-3`));
  await expect(page.getByLabel(/^Date d'opération/)).toHaveValue("Date");
  await expect(page.getByText(/Colonnes reprises du dernier import/)).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("month review: open items are confirmed, the month stays reopenable", async ({ page }) => {
  const problems = watchConsole(page);
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}/month-review`);
  await expect(page.getByText(/Ce n'est pas une clôture comptable/)).toBeVisible();
  await expectAccessible(page, "month review");
  await page.getByRole("button", { name: "J'ai revu ce mois" }).click();
  const anyway = page.getByRole("button", { name: "Terminer quand même" });
  await expect(anyway.or(page.getByText(/^Revu par/))).toBeVisible();
  if (await anyway.isVisible()) await anyway.click();
  await expect(page.getByText(/^Revu par/)).toBeVisible();
  await page.getByRole("button", { name: "Utile", exact: true }).click();
  await expect(page.getByText("Merci, c'est noté.")).toBeVisible();
  await page.getByRole("button", { name: "Rouvrir la revue" }).click();
  await expect(page.getByRole("button", { name: "J'ai revu ce mois" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("reminders and usage measurement are chosen in one place, and can be refused", async ({ page }) => {
  const problems = watchConsole(page);
  const s = seed();
  await login(page, s.approver, "/app/rappels");
  await expect(page.getByRole("heading", { name: "Rappels", level: 1 })).toBeVisible();
  const email = page.getByRole("group", { name: "Dépenses à approuver" }).getByLabel("Par e-mail");
  await expect(email).not.toBeChecked();
  await email.click();
  await expect(email).toBeChecked();
  await page.reload();
  await expect(email).toBeChecked();
  await expectAccessible(page, "reminders");
  const refuse = page.getByRole("button", { name: "Refuser" });
  await expect(refuse.or(page.getByText("KORAYA ne mesure pas votre utilisation."))).toBeVisible();
  if (await refuse.isVisible()) {
    await page.getByRole("button", { name: "Accepter" }).click();
    await expect(page.getByRole("button", { name: "Accepter" })).toHaveAttribute("aria-pressed", "true");
    await refuse.click();
    await expect(refuse).toHaveAttribute("aria-pressed", "true");
  }
  expect(problems).toEqual([]);
});

test("Personnel: the summary of a finished month shows the backend's figures and takes an answer", async ({ page, context }) => {
  await context.clock.setSystemTime(new Date("2027-01-04T12:00:00Z"));
  const problems = watchConsole(page);
  const base = test.info().project.use.baseURL!;
  const { person } = JSON.parse(execFileSync(process.execPath, ["tests/integration/seed-personal.mjs", base], { encoding: "utf8", timeout: 200_000 }));
  await page.setViewportSize({ width: 360, height: 780 });
  await login(page, person, "/app/personnel");
  await page.getByRole("link", { name: "Voir le bilan" }).click();
  await expect(page.getByRole("heading", { name: "Bilan · Décembre 2026" })).toBeVisible();
  await expect(page.locator("#ps-month-title")).toContainText("FCFA");
  await expectAccessible(page, "personal summary");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Pas utile" }).click();
  await expect(page.getByText("Merci, c'est noté.")).toBeVisible();
  await page.goto("/app/personnel/profil");
  await page.getByRole("button", { name: "Rappels" }).click();
  await expect(page.getByRole("checkbox", { name: "Par e-mail" })).not.toBeChecked();
  await expectAccessible(page, "personal reminders");
  expect(problems).toEqual([]);
});
