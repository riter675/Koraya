import { expect, test, type APIRequestContext } from "@playwright/test";
import { expectAccessible } from "./helpers";

const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";

/** Confirmation links received by an address, most recent first (local mail sink, fictional address). */
async function links(request: APIRequestContext, email: string): Promise<string[]> {
  const found = await (await request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
  return Promise.all((found.messages as { ID: string }[]).map(async (m) => {
    const { Text } = await (await request.get(`${MAILPIT}/api/v1/message/${m.ID}`)).json();
    return /\/verify-email\?token=\S+/.exec(Text)?.[0] ?? "";
  }));
}

test("an unconfirmed account can ask for a new link from the login page and then sign in", async ({ page, request }) => {
  const email = `verif-${Date.now()}@example.com`;
  const password = "phrase de passe fictive 42";
  await page.goto("/register");
  await page.getByLabel("Prénom").fill("Afi");
  await page.getByLabel("Nom", { exact: false }).nth(1).fill("Exemple");
  await page.getByLabel(/Adresse e-mail/).fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('input[name="confirm"]').fill(password);
  await page.getByRole("button", { name: "Créer le compte" }).click();
  await expect(page.getByRole("heading", { name: "Vérifiez votre boîte de réception" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Recevoir un nouveau lien" })).toBeVisible();
  await expect.poll(async () => (await links(request, email)).length).toBe(1);

  await page.getByRole("link", { name: "Aller à la connexion" }).click();
  await page.getByLabel(/Adresse e-mail/).fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByText("n'est pas encore confirmée")).toBeVisible();
  await expectAccessible(page, "/login, unconfirmed address");
  await page.getByRole("button", { name: "Recevoir un nouveau lien" }).click();
  await expect(page.getByText("un nouveau lien vient d'être envoyé")).toBeVisible();
  await expect.poll(async () => (await links(request, email)).length).toBe(2);

  await page.goto((await links(request, email))[0] ?? "");
  await expect(page.getByText("Votre adresse e-mail est confirmée.")).toBeVisible();
  await page.getByRole("link", { name: "Se connecter" }).click();
  await page.getByLabel(/Adresse e-mail/).fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/app/);
});
