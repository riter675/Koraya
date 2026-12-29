import { expect, test } from "@playwright/test";
import { expectAccessible, login, seed, watchConsole } from "./helpers";

test.describe.configure({ mode: "serial" });

test("session stays server-side: HttpOnly cookie, nothing in web storage", async ({ page, context, browserName }) => {
  const s = seed();
  const signedIn = page.waitForResponse((r) => r.url().endsWith("/bff/auth/login"));
  await login(page, s.approver);
  const sent = (await (await signedIn).headersArray()).filter((h) => h.name.toLowerCase() === "set-cookie" && h.value.includes("koraya-session="));
  expect(sent).toHaveLength(1);
  expect(sent[0]!.value).toMatch(/; HttpOnly/i);
  expect(sent[0]!.value).toMatch(/; SameSite=Lax/i);
  const cookies = await context.cookies();
  const session = cookies.find((c) => c.name.endsWith("koraya-session"));
  expect(session?.httpOnly).toBe(true);
  if (browserName !== "webkit") expect(session?.sameSite).toBe("Lax"); // WebKit on Windows does not report it back; the header above does
  const storage = await page.evaluate(() => [Object.keys(window.localStorage), Object.keys(window.sessionStorage)]);
  expect(storage).toEqual([[], []]);
  const html = await page.content();
  expect(html).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/); // no JWT anywhere in the page
});

test("reconciliation: automatic run, then a person confirms the proposal", async ({ page }) => {
  const s = seed();
  const problems = watchConsole(page);
  await login(page, s.approver, `/app/${s.orgId}/reconciliation`);
  await page.getByLabel("Relevé (côté banque / opérateur)").selectOption({ label: "Compte courant (XOF)" });
  await page.getByLabel("Livres (côté comptabilité)").selectOption({ label: "Banque (521) (XOF)" });
  await page.getByRole("button", { name: "Lancer le rapprochement" }).click();
  const stats = page.getByRole("status").filter({ hasText: "Lignes de relevé" });
  await expect(stats).toContainText("Confirmés automatiquement");
  await expect(stats).toContainText("3");
  await expect(page.getByText("Écart 500 F CFA")).toBeVisible();
  await expectAccessible(page, "reconciliation");
  // Hold to confirm: a short press decides nothing and says what to do.
  const hold = page.getByRole("button", { name: "Maintenir pour confirmer" });
  await hold.click();
  await expect(page.getByText("Gardez appuyé jusqu'au bout.")).toBeVisible();
  await expect(page.getByText("Écart 500 F CFA")).toBeVisible();
  // Keyboard: an ordinary confirmation, which can be refused.
  await hold.focus();
  await page.keyboard.press("Enter");
  const ask = page.getByRole("dialog", { name: "Confirmer ce rapprochement ?" });
  await expect(ask).toBeVisible();
  await expect(ask.getByRole("button", { name: "Confirmer le rapprochement" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(ask).toBeHidden();
  await expect(page.getByText("Écart 500 F CFA")).toBeVisible();
  // Held to the end, the decision is recorded.
  await hold.hover();
  await page.mouse.down();
  await expect(page.getByText("Aucune proposition à valider")).toBeVisible();
  await page.mouse.up();
  await expect(page.getByText("Aucune proposition à valider")).toBeVisible();
  // Keyboard: arrow keys move between tabs and activate them (ARIA tabs pattern).
  await page.getByRole("tab", { name: "À valider" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Exceptions" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Exceptions" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Frais de tenue de compte")).toBeVisible();
  expect(problems).toEqual([]);
});

test("expense: approval over budget requires a justification", async ({ page }) => {
  const s = seed();
  await login(page, s.approver, `/app/${s.orgId}/expenses/${s.expenseId}`);
  await page.getByRole("button", { name: "Approuver", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Dépassement de budget" });
  await expect(dialog).toContainText("Cette approbation dépasserait le budget.");
  await expect(dialog.getByRole("button", { name: "Approuver malgré le dépassement" })).toBeDisabled();
  await dialog.getByLabel("Motif").fill("Commande anticipée validée en comité.");
  await dialog.getByRole("button", { name: "Approuver malgré le dépassement" }).click();
  await expect(page.getByText("Dépassement de budget accepté")).toBeVisible();
  await expectAccessible(page, "expense detail");
});

test("expense form keeps amounts exact", async ({ page }) => {
  const s = seed();
  await login(page, s.approver, `/app/${s.orgId}/expenses/new`);
  await page.getByLabel("Description").fill("Abonnement annuel");
  await page.getByLabel("Montant").fill("9 876 543");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await page.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
  await expect(page.getByText("9 876 543 F CFA")).toBeVisible();
});

test("pages outside the role are not loaded", async ({ page }) => {
  const s = seed();
  const forbidden: string[] = [];
  page.on("response", (r) => { if (r.status() === 403) forbidden.push(r.url()); });
  await login(page, s.approver, `/app/${s.orgId}/audit`);
  await expect(page.getByText("Accès réservé")).toBeVisible();
  expect(forbidden).toEqual([]);
});

test("owner screens are accessible", async ({ page }) => {
  const s = seed();
  const problems = watchConsole(page);
  await login(page, s.owner);
  for (const path of ["", "/reports", "/budgets", "/suppliers", "/expenses", "/transactions", "/imports", "/sources", "/members", "/settings", "/audit", "/developers/api-keys", "/developers/webhooks"]) {
    await page.goto(`/app/${s.orgId}${path}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expectAccessible(page, path || "overview");
  }
  expect(problems).toEqual([]);
});

test("help centre: search the questions, then send a complaint and get a reference", async ({ page }) => {
  const s = seed();
  const problems = watchConsole(page);
  await login(page, s.approver, `/app/${s.orgId}`);
  await page.getByRole("link", { name: "Aide et réclamations" }).first().click();
  await expect(page.getByRole("heading", { name: "Comment pouvons-nous vous aider ?" })).toBeVisible();
  await page.getByLabel("Rechercher dans les questions").fill("depassement");
  await expect(page.getByText("Que signifie « Dépassement en attente » sur un budget ?")).toBeVisible();
  await expect(page.getByText("J'ai oublié mon mot de passe")).toHaveCount(0);
  await page.getByLabel("Type de demande").selectOption({ label: "Réclamation" });
  await page.getByLabel("Objet").fill("Import refusé");
  await page.getByLabel("Votre message").fill("Mon relevé CSV est refusé sans explication claire.");
  await page.getByRole("button", { name: "Envoyer" }).click();
  await expect(page.getByRole("status").filter({ hasText: /SUP-[2-9A-HJ-NP-Z]{6}/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mes demandes" })).toBeVisible();
  await expectAccessible(page, "help");
  expect(problems).toEqual([]);
});
