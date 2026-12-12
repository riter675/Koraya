import { expect, test, type Page } from "@playwright/test";
import { expectAccessible, login, seed, watchConsole } from "./helpers";

// V2 lot B: reference data is renamed, archived and restored; budgets are revised with a kept history.
// Every object here is created by the test itself, so the seeded data used by the other specs stays untouched.
test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString(36);

async function confirm(page: Page, title: string, button: string) {
  const dialog = page.getByRole("dialog", { name: title });
  await dialog.getByRole("button", { name: button, exact: true }).click();
  await expect(dialog).toBeHidden();
}

test("sources and accounts: rename, archive safely, restore", async ({ page }) => {
  const s = seed();
  const problems = watchConsole(page);
  await login(page, s.owner, `/app/${s.orgId}/sources`);
  const source = `Caisse ${stamp}`;
  const account = `Caisse principale ${stamp}`;

  await page.getByRole("button", { name: "Nouvelle source" }).click();
  const create = page.getByRole("dialog", { name: "Nouvelle source" });
  await create.getByLabel("Nom").fill(source);
  await create.getByLabel("Type").selectOption("OTHER");
  await create.getByRole("button", { name: "Déclarer" }).click();
  await expect(page.getByRole("heading", { name: source })).toBeVisible();

  const panel = page.locator("div").filter({ has: page.getByRole("heading", { name: source }) }).filter({ has: page.getByRole("button", { name: "Compte" }) }).last();
  await panel.getByRole("button", { name: "Compte" }).click();
  const acc = page.getByRole("dialog", { name: "Nouveau compte" });
  await acc.getByLabel("Nom du compte").fill(account);
  await acc.getByRole("button", { name: "Ajouter" }).click();
  await expect(page.getByText(account)).toBeVisible();

  // A source with an active account cannot be archived: the refusal is explained in French, inside the dialog.
  await page.getByRole("button", { name: `Archiver ${source}` }).click();
  const refuse = page.getByRole("dialog", { name: "Archiver la source" });
  await refuse.getByRole("button", { name: "Archiver", exact: true }).click();
  await expect(refuse).toContainText("Archivez d'abord les comptes actifs de cette source.");
  await refuse.getByRole("button", { name: "Annuler" }).click();

  // Rename under If-Match.
  await page.getByRole("button", { name: `Renommer ${source}` }).click();
  const rename = page.getByRole("dialog", { name: "Renommer la source" });
  await rename.getByLabel("Nom").fill(`${source} renommée`);
  await rename.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("heading", { name: `${source} renommée` })).toBeVisible();

  // Archive the account, then the source; both stay visible with archived items shown, and come back on restore.
  await page.getByRole("button", { name: `Archiver ${account}` }).click();
  await confirm(page, "Archiver le compte", "Archiver");
  await expect(page.getByText(account)).toBeHidden();
  await page.getByRole("button", { name: `Archiver ${source} renommée` }).click();
  await confirm(page, "Archiver la source", "Archiver");
  await expect(page.getByRole("heading", { name: `${source} renommée` })).toBeHidden();

  await page.getByLabel("Afficher les archivés").check();
  await expect(page.getByRole("heading", { name: `${source} renommée` })).toContainText("Archivée");
  await expect(page.getByRole("button", { name: `Restaurer ${account}` })).toBeHidden(); // its source is archived
  await expectAccessible(page, "sources with archived items");
  const archivedPanel = page.locator("div").filter({ has: page.getByRole("heading", { name: `${source} renommée` }) }).filter({ has: page.getByRole("button", { name: "Restaurer" }) }).last();
  await archivedPanel.getByRole("button", { name: "Restaurer" }).click();
  await confirm(page, "Restaurer la source", "Restaurer");
  await page.getByRole("button", { name: `Restaurer ${account}` }).click();
  await confirm(page, "Restaurer le compte", "Restaurer");
  await page.getByLabel("Afficher les archivés").uncheck();
  await expect(page.getByText(account, { exact: true })).toBeVisible(); // the "restauré" toast may still be up
  expect(problems).toEqual([]);
});

test("categories: rename, archive and restore", async ({ page }) => {
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}/transactions`);
  const name = `Déplacements ${stamp}`;
  await page.getByRole("button", { name: "Catégories" }).click();
  const dialog = page.getByRole("dialog", { name: "Catégories" });
  await dialog.getByLabel("Nouvelle catégorie").fill(name);
  await dialog.getByRole("button", { name: "Ajouter" }).click();
  await expect(dialog.getByText(name, { exact: true })).toBeVisible();

  await dialog.getByRole("button", { name: `Modifier ${name}` }).click();
  await dialog.getByLabel("Nom", { exact: false }).first().fill(`${name} terrain`);
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await expect(dialog.getByText(`${name} terrain`, { exact: true })).toBeVisible();

  await dialog.getByRole("button", { name: `Archiver ${name} terrain` }).click();
  await dialog.getByRole("button", { name: "Archiver", exact: true }).click();
  await expect(dialog.getByText(`${name} terrain`, { exact: true })).toBeHidden();
  await dialog.getByLabel("Afficher les archivées").check();
  await expect(dialog.getByRole("button", { name: `Restaurer ${name} terrain` })).toBeVisible();
  await expectAccessible(page, "categories dialog");
  await dialog.getByRole("button", { name: `Restaurer ${name} terrain` }).click();
  await expect(dialog.getByRole("button", { name: `Archiver ${name} terrain` })).toBeVisible();
});

test("budget revision requires a reason and is kept in the history", async ({ page }) => {
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}/transactions`);
  // A dedicated category, so this budget cannot overlap the seeded one.
  const category = `Formation ${stamp}`;
  await page.getByRole("button", { name: "Catégories" }).click();
  const cats = page.getByRole("dialog", { name: "Catégories" });
  await cats.getByLabel("Nouvelle catégorie").fill(category);
  await cats.getByRole("button", { name: "Ajouter" }).click();
  await expect(cats.getByText(category, { exact: true })).toBeVisible();

  await page.goto(`/app/${s.orgId}/budgets`);
  const budget = `Formation du mois ${stamp}`;
  await page.getByRole("button", { name: "Nouveau budget" }).click();
  const create = page.getByRole("dialog", { name: "Nouveau budget" });
  await create.getByLabel("Nom").fill(budget);
  await create.getByLabel("Catégorie").selectOption({ label: category });
  await create.getByLabel("Plafond").fill("200 000");
  await create.getByRole("button", { name: "Créer" }).click();
  await expect(create).toBeHidden();

  const card = page.locator("div").filter({ has: page.getByRole("heading", { name: budget }) }).filter({ has: page.getByRole("button", { name: "Modifier" }) }).last();
  await card.getByRole("button", { name: "Modifier" }).click();
  const edit = page.getByRole("dialog", { name: "Modifier le budget" });
  await edit.getByLabel("Plafond (XOF)").fill("150 000");
  await edit.getByRole("button", { name: "Enregistrer" }).click();
  await expect(edit).toContainText("Indiquez le motif : il sera conservé dans l'historique du budget.");
  await edit.getByLabel("Motif de la modification").fill("Report d'une session au trimestre suivant");
  await edit.getByRole("button", { name: "Enregistrer" }).click();
  await expect(edit).toBeHidden();
  await expect(card).toContainText("150 000");

  await card.getByRole("button", { name: "Historique" }).click();
  const history = page.getByRole("dialog", { name: "Historique du budget" });
  await expect(history).toContainText("Modification · version 1");
  await expect(history).toContainText("Motif : Report d'une session au trimestre suivant");
  await expect(history).toContainText("Création · version 0");
  await expectAccessible(page, "budget history");
});
