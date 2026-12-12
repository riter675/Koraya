import { test, type Page } from "@playwright/test";
import { appendFileSync, mkdirSync } from "node:fs";
import { login, seed } from "../e2e/helpers";

const OUT = process.env.CAPTURE_DIR ?? "test-results/captures";
const PUBLIC = process.env.CAPTURE_PUBLIC_BASE;
mkdirSync(OUT, { recursive: true });
const report = `${OUT}/rapport.tsv`;
// CAPTURE_VIEWPORT=390x844 (phone) or 820x1180 (tablet) runs the same tour at another size.
const VIEWPORT = process.env.CAPTURE_VIEWPORT?.match(/^(\d+)x(\d+)$/);
if (VIEWPORT) test.use({ viewport: { width: Number(VIEWPORT[1]), height: Number(VIEWPORT[2]) } });

async function shot(page: Page, name: string, path: string) {
  const errors: string[] = [];
  const onConsole = (m: { type(): string; text(): string }) => { if (m.type() === "error") errors.push(m.text().slice(0, 160)); };
  const onPageError = (e: Error) => errors.push(`pageerror: ${e.message.slice(0, 160)}`);
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  let status = 0;
  try {
    const res = await page.goto(path);
    status = res?.status() ?? 0;
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    await page.waitForTimeout(400); // let charts and toasts settle
  } catch (e) {
    errors.push(`navigation: ${(e as Error).message.slice(0, 160)}`);
  }
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  const h1 = (await page.locator("h1").first().textContent({ timeout: 2_000 }).catch(() => null))?.trim() ?? "";
  const finalPath = new URL(page.url()).pathname;
  appendFileSync(report, [name, path, status, finalPath, h1, errors.join(" | ")].join("\t") + "\n");
  page.off("console", onConsole);
  page.off("pageerror", onPageError);
}

test("public pages (live site)", async ({ page }) => {
  test.skip(!PUBLIC, "CAPTURE_PUBLIC_BASE not set");
  const pages: [string, string][] = [
    ["01-accueil", "/"], ["02-connexion", "/login"], ["03-inscription", "/register"],
    ["04-mot-de-passe-oublie", "/forgot-password"], ["05-reinitialisation-sans-lien", "/reset-password"],
    ["06-verification-email-sans-lien", "/verify-email"], ["07-invitation-sans-lien", "/invitations/accept"],
    ["08-connexion-mfa-sans-session", "/login/mfa"], ["09-page-inexistante", "/page-qui-nexiste-pas"],
    ["10-espace-sans-session", "/app"],
  ];
  for (const [name, path] of pages) await shot(page, name, new URL(path, PUBLIC).toString());
});

test("signed-in workspace (local stack, demo data)", async ({ page }) => {
  const s = seed();
  await login(page, s.owner);
  const org = `/app/${s.orgId}`;
  const pages: [string, string][] = [
    ["20-choix-organisation", "/app"], ["21-tableau-de-bord", org], ["22-transactions", `${org}/transactions`],
    ["23-sources-et-comptes", `${org}/sources`], ["24-imports", `${org}/imports`], ["25-nouvel-import", `${org}/imports/new`],
    ["27-rapprochement", `${org}/reconciliation`], ["28-depenses", `${org}/expenses`], ["29-nouvelle-depense", `${org}/expenses/new`],
    ["30-detail-depense", `${org}/expenses/${s.expenseId}`], ["31-modifier-depense", `${org}/expenses/${s.expenseId}/edit`],
    ["32-fournisseurs", `${org}/suppliers`], ["33-budgets", `${org}/budgets`], ["34-rapports", `${org}/reports`],
    ["35-membres", `${org}/members`], ["36-journal-audit", `${org}/audit`], ["37-parametres-organisation", `${org}/settings`],
    ["38-cles-api", `${org}/developers/api-keys`], ["39-webhooks", `${org}/developers/webhooks`],
    ["41-mon-compte", "/app/account"], ["42-nouvelle-organisation", "/app/organizations/new"], ["43-aide", "/app/help"],
  ];
  for (const [name, path] of pages) await shot(page, name, path);

});

test("approver view (FINANCE_MANAGER)", async ({ page }) => {
  const s = seed();
  await login(page, s.approver);
  await shot(page, "50-gestionnaire-tableau-de-bord", `/app/${s.orgId}`);
  await shot(page, "51-gestionnaire-depenses", `/app/${s.orgId}/expenses`);
});

test("detail pages (local stack)", async ({ page }) => {
  const s = seed();
  await login(page, s.owner);
  const org = `/app/${s.orgId}`;
  await page.goto(`${org}/imports`);
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  // Rows open the detail on click (no link): follow the first one, then capture that URL.
  await page.getByRole("button", { name: /Ouvrir l'import/ }).or(page.getByRole("row", { name: /Ouvrir l'import/ })).first().click({ timeout: 5_000 }).catch(() => {});
  await page.waitForURL(/\/imports\/[0-9a-f-]{36}$/, { timeout: 5_000 }).catch(() => {});
  if (/\/imports\/[0-9a-f-]{36}$/.test(page.url())) await shot(page, "26-detail-import", new URL(page.url()).pathname);
  await page.goto(`${org}/developers/webhooks`);
  const hook = await page.locator(`a[href*="/developers/webhooks/"]`).first().getAttribute("href", { timeout: 3_000 }).catch(() => null);
  if (hook) await shot(page, "40-detail-webhook", hook);
});
