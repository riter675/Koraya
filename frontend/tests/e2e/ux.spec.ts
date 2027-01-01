import { expect, test } from "@playwright/test";
import { expectAccessible, login, seed, watchConsole } from "./helpers";

// Journeys changed by the UX pass: consequences are confirmed first, filters are kept in the URL, and each empty or
// finished step leads to the next one. Everything written here is created by the test itself.
const stamp = Date.now().toString(36);

test("a new expense is cancelled only after a confirmation that can be declined", async ({ page }) => {
  const s = seed();
  const problems = watchConsole(page);
  await login(page, s.owner, `/app/${s.orgId}/expenses/new`);
  // A refused form brings the person to the first field to correct.
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page.getByLabel("Description")).toBeFocused();
  await page.getByLabel("Description").fill(`Essai ${stamp}`);
  await page.getByLabel("Montant").fill("12 500");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page.getByRole("heading", { name: `Essai ${stamp}` })).toBeVisible();
  await expect(page.getByText("Déclaré", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Annuler la dépense" }).click();
  const dialog = page.getByRole("dialog", { name: "Annuler cette dépense ?" });
  await expectAccessible(page, "cancel expense dialog");
  await dialog.getByRole("button", { name: "Garder la dépense" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Soumettre" })).toBeVisible();

  await page.getByRole("button", { name: "Annuler la dépense" }).click();
  await dialog.getByRole("button", { name: "Annuler la dépense" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Soumettre" })).toBeHidden();
  expect(problems).toEqual([]);
});

test("a supplier is found, then archived after confirmation", async ({ page }) => {
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}/suppliers`);
  const name = `Papeterie ${stamp}`;
  await page.getByRole("button", { name: "Nouveau fournisseur" }).click();
  const form = page.getByRole("dialog", { name: "Nouveau fournisseur" });
  await form.getByLabel("Nom").fill(name);
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(form).toBeHidden();
  await page.getByRole("searchbox", { name: "Rechercher" }).fill(name);
  await page.getByRole("button", { name: "Lancer la recherche" }).click();
  await expect(page).toHaveURL(/q=Papeterie/);
  await page.getByRole("button", { name: `Archiver ${name}` }).click();
  const dialog = page.getByRole("dialog", { name: "Archiver le fournisseur" });
  await dialog.getByRole("button", { name: "Archiver", exact: true }).click();
  await expect(page.getByText("Aucun fournisseur ne correspond")).toBeVisible();
  await page.getByRole("button", { name: "Effacer la recherche" }).click();
  await expect(page).not.toHaveURL(/q=/);
});

test("changing a role is confirmed, and declining leaves it unchanged", async ({ page }) => {
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}/members`);
  const role = page.getByRole("combobox").first();
  const before = await role.inputValue();
  await role.selectOption("VIEWER");
  const dialog = page.getByRole("dialog", { name: "Changer le rôle" });
  await expect(dialog).toContainText("Lecteur");
  await dialog.getByRole("button", { name: "Annuler" }).click();
  await expect(role).toHaveValue(before);
  await page.getByRole("button", { name: "Inviter", exact: true }).click();
  const invite = page.getByRole("dialog", { name: "Inviter un membre" });
  await invite.getByLabel("Rôle").selectOption("AUDITOR");
  await expect(invite).toContainText("Ne modifie rien.");
  await expectAccessible(page, "invite dialog");
});

test("requiring the second factor says who would lose access, before doing it", async ({ page }) => {
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}/settings`);
  await page.getByRole("button", { name: "Exiger pour tous" }).click();
  const dialog = page.getByRole("dialog", { name: "Exiger la double authentification ?" });
  await expect(dialog).toContainText("perdra l'accès aux données");
  await dialog.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByText("Facultative", { exact: true })).toBeVisible();
});

test("report filters live in the URL and survive a reload", async ({ page }) => {
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}/reports?report=expenses-by-category`);
  await page.getByLabel("Base").selectOption("APPROVED_EXPENSES");
  await expect(page).toHaveURL(/basis=APPROVED_EXPENSES/);
  await page.reload();
  await expect(page.getByLabel("Base")).toHaveValue("APPROVED_EXPENSES");
  await expect(page.getByText("Déclaré", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Effacer les filtres" }).click();
  await expect(page.getByLabel("Base")).toHaveValue("IMPORTED_DEBITS");
  await expect(page.getByText("Importé", { exact: true })).toBeVisible();
});

test("importing from an account keeps that account, and errors lead to the field", async ({ page }) => {
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}/sources`);
  const link = page.getByRole("link", { name: /^Importer un relevé sur / }).first();
  const account = (await link.getAttribute("href"))!.split("account=")[1]!;
  await link.click();
  await expect(page.getByRole("combobox", { name: /^Compte/ })).toHaveValue(account);
  await page.getByRole("button", { name: "Lancer l'import" }).click();
  await expect(page.getByText("Choisissez un fichier.")).toBeVisible();
  await page.locator("#import-file").setInputFiles({ name: "releve.csv", mimeType: "text/csv", buffer: Buffer.from("Date;Libellé;Montant;Référence\n01/12/2026;Essai;1500,00;R1\n") });
  await expect(page.getByRole("heading", { name: "Étape 2 sur 2 · Colonnes du fichier" })).toBeVisible();
  await expect(page.getByLabel("Format des dates")).toHaveValue("dd/MM/yyyy");
  await expect(page.getByRole("button", { name: /Colonnes facultatives/ })).toContainText("référence");
  await expectAccessible(page, "import mapping");
});

test("creating an organization asks for one thing, the rest is folded", async ({ page }) => {
  const s = seed();
  await login(page, s.owner, "/app/organizations/new");
  await expect(page.getByLabel("Raison sociale")).toBeVisible();
  await expect(page.getByLabel("RCCM")).toBeHidden();
  await page.getByRole("button", { name: /Informations légales et contact/ }).click();
  await expect(page.getByLabel("RCCM")).toBeVisible();
  await expectAccessible(page, "create organization");
});
