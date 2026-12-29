import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { expectAccessible, login, watchConsole } from "./helpers";

// KORAYA Personnel against the local docker compose backend (PERSONAL_ENABLED=true there), synthetic data only.
// Each test seeds its own fictional person through the BFF (tests/integration/seed-personal.mjs).
interface PersonalSeed {
  person: { email: string; password: string };
  spaceId?: string;
  accounts?: { momo: string; bank: string; cash: string };
}
const seedPersonal = (...args: string[]): PersonalSeed => {
  const base = test.info().project.use.baseURL!;
  return JSON.parse(execFileSync(process.execPath, ["tests/integration/seed-personal.mjs", base, ...args], { encoding: "utf8", timeout: 200_000 }));
};

/**
 * The fictional ledger is dated 1-13 December 2026 and the screens talk about the browser's current month, so the
 * browser's clock starts the day after the ledger ends (Africa/Lome is UTC). Only Date is moved: timers keep running,
 * and the backend keeps the real date, which must not be earlier than the ledger.
 */
const LEDGER_NOW = new Date("2026-12-14T12:00:00Z");
test.beforeEach(async ({ context }) => { await context.clock.setSystemTime(LEDGER_NOW); });

/** Matches a text whatever the spaces between its words (money uses no-break spaces; adjacent cells have none). */
const loose = (text: string) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s*"));

/** The three phone sizes of the P3 definition of done. */
const PHONES = [{ width: 360, height: 780 }, { width: 393, height: 852 }, { width: 412, height: 915 }];

/**
 * Nothing wider than the screen, and no block wider than the column: an overflow clipped by a parent does not widen the
 * document, so the second check catches what the first misses (a carousel once widened the column to 950 px).
 */
async function noHorizontalOverflow(page: Page, label: string) {
  const r = await page.evaluate(() => {
    const main = document.querySelector(".ps-main")!.getBoundingClientRect();
    const blocks = [...document.querySelectorAll(".ps-main > * > *, .ps-main > * > * > section")]
      .filter((el) => el.getBoundingClientRect().right > main.right + 1)
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 60));
    return { page: document.documentElement.scrollWidth - window.innerWidth, blocks };
  });
  expect(r.page, `horizontal overflow on ${label}`).toBeLessThanOrEqual(0);
  expect(r.blocks, `blocks wider than the column on ${label}`).toEqual([]);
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
    await expect(page.getByText("2 compte(s) sans solde déclaré, non compté(s) : KORAYA n'invente aucun solde.")).toBeVisible();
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
  // The read-only tests share one seeded person (registration is rate-limited); the declare test seeds its own.
  let ledger: PersonalSeed;
  const sharedLedger = () => (ledger ??= seedPersonal());
  test.describe.configure({ timeout: 240_000 });

  test("the home shows the backend's 248 350 FCFA, accessible in light and dark at three phone sizes", async ({ page }) => {
    const problems = watchConsole(page);
    const { person } = sharedLedger();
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

  test("the home repeats the backend's month and pockets, never a sum of its own", async ({ page }) => {
    const problems = watchConsole(page);
    const { person } = sharedLedger();
    await login(page, person, "/app/personnel");
    await page.waitForURL("**/app/personnel");
    const pockets = page.getByRole("list", { name: "Vos comptes" });
    await expect(pockets.getByRole("link")).toHaveText([loose("Mobile money 64 850 FCFA estimé"), loose("Banque 165 000 FCFA estimé"), loose("Espèces 18 500 FCFA estimé")]);
    await expect(pockets.getByRole("button", { name: "Ajouter un compte" })).toBeVisible();
    // Income, expenses and transfer fees are three backend lines; the net is the backend's netMinor.
    const month = page.locator(".ps-month");
    await expect(month.getByRole("heading")).toHaveText("Vous avez gardé 188 850 FCFA ce mois-ci.");
    await expect(month.locator(".ps-row")).toHaveText([loose("Entrées + 285 000 FCFA"), loose("Dépenses − 95 650 FCFA"), loose("Frais de virement − 500 FCFA")]);
    // A transfer is one line, named by its other side, with the backend's fee.
    const recent = page.getByRole("region", { name: "Récemment" });
    await expect(recent.getByRole("listitem")).toHaveCount(3);
    await expect(recent.getByText(loose("Virement · ni entrée ni sortie · 500 FCFA de frais"))).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "À la une" })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("comptes and an account page show the backend's estimate and how it was built", async ({ page }) => {
    const problems = watchConsole(page);
    const { person, accounts } = sharedLedger();
    await login(page, person, "/app/personnel/comptes");
    await page.waitForURL("**/app/personnel/comptes");
    await expect(page.locator(".ps-total .ps-figure")).toHaveText(["248 350 FCFA"]);
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Mobile money", "Banque", "Espèces"]);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const p of PHONES) { await page.setViewportSize(p); await noHorizontalOverflow(page, `comptes ${scheme} ${p.width}`); }
      await expectAccessible(page, `comptes ${scheme}`);
    }
    await page.emulateMedia({ colorScheme: "light" });

    await page.getByRole("link", { name: loose("Mobile money Mobile money · FCFA 64 850 FCFA estimé") }).click();
    await page.waitForURL(`**/comptes/${accounts!.momo}`);
    await expect(page.getByRole("heading", { level: 1, name: "Mobile money" })).toBeVisible();
    await expect(page.getByText("Estimé, pas un relevé vérifié")).toBeVisible();
    const calc = page.getByRole("region", { name: "Comment ce solde est estimé" });
    await expect(calc.locator(".ps-row")).toHaveText([loose("Déclaré le 30 nov. 42 000 FCFA"), loose("5 opération(s) depuis +22 850 FCFA"), loose("= estimé 64 850 FCFA")]);
    // The excluded import stays visible, marked, and counts nowhere.
    await expect(page.getByText("Transport · importée · exclue des totaux")).toBeVisible();
    await expect(page.getByText("Depuis Banque")).toBeVisible();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const p of PHONES) { await page.setViewportSize(p); await noHorizontalOverflow(page, `account ${scheme} ${p.width}`); }
      await expectAccessible(page, `account ${scheme}`);
    }
    // Arrow keys move between the two tabs.
    await page.getByRole("tab", { name: "Opérations" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Déclarations (1)" })).toBeFocused();
    await expect(page.getByRole("tab", { name: "Déclarations (1)" })).toHaveAttribute("aria-selected", "true");
    expect(problems).toEqual([]);
  });

  test("declaring restarts the estimate from the backend, Annuler withdraws it, and a withdrawal asks first", async ({ page }) => {
    const problems = watchConsole(page);
    const { person, accounts } = seedPersonal();
    await login(page, person, `/app/personnel/comptes/${accounts!.cash}`);
    await page.waitForURL(`**/comptes/${accounts!.cash}`);
    const estimate = page.locator(".ps-account-head .ps-display");
    await expect(estimate).toHaveText("18 500 FCFA");

    await page.getByRole("button", { name: "Déclarer un solde" }).click();
    const sheet = page.getByRole("dialog", { name: "Déclarer un solde" });
    for (const k of ["2", "0", "0", "0", "0"]) await sheet.getByRole("button", { name: k, exact: true }).click();
    // The backend's estimate beside the typed value; no client-side difference.
    await expect(sheet.locator(".ps-compare .ps-row")).toHaveText([loose("Estimé aujourd'hui 18 500 FCFA"), loose("Votre déclaration 20 000 FCFA")]);
    await expect(sheet.getByText(/Écart/)).toHaveCount(0);
    await expectAccessible(page, "declare sheet");
    await sheet.getByRole("button", { name: "Déclarer ce solde" }).click();
    await expect(page.getByText("Solde déclaré : 20 000 FCFA")).toBeVisible();
    await expect(estimate).toHaveText("20 000 FCFA");

    // « Annuler » is a real withdrawal: the estimate goes back to the backend's previous one.
    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(page.getByText("Déclaration retirée")).toBeVisible();
    await expect(estimate).toHaveText("18 500 FCFA");

    // An overdraft is a negative declaration, typed as a positive amount.
    await page.getByRole("button", { name: "Déclarer un solde" }).click();
    for (const k of ["1", "5", "0", "0"]) await sheet.getByRole("button", { name: k, exact: true }).click();
    await sheet.getByRole("checkbox", { name: "Solde négatif (découvert)" }).check();
    await expect(sheet.getByLabel("Montant saisi")).toHaveText("−1 500 FCFA");
    await sheet.getByRole("button", { name: "Déclarer ce solde" }).click();
    await expect(page.getByText("Solde déclaré : −1 500 FCFA")).toBeVisible();
    await expect(estimate).toHaveText("−1 500 FCFA");

    // Withdrawing from the history is definitive, so it needs a second, explicit tap.
    await page.getByRole("tab", { name: /Déclarations/ }).click();
    await page.getByRole("button", { name: "Retirer cette déclaration" }).first().click();
    const confirm = page.getByRole("group", { name: "Confirmer le retrait" });
    await expect(confirm.getByText(/Le retrait est définitif/)).toBeVisible();
    await expect(estimate).toHaveText("−1 500 FCFA");
    await expectAccessible(page, "withdraw confirmation");
    await confirm.getByRole("button", { name: "Retirer définitivement" }).click();
    await expect(estimate).toHaveText("18 500 FCFA");
    await expect(page.locator(".ps-decl[data-status=withdrawn]")).toHaveCount(2);
    expect(problems).toEqual([]);
  });

  test("a transfer whose details cannot be loaded says so, and « Réessayer » brings them back", async ({ page }) => {
    const { person, accounts } = sharedLedger();
    // Simulate transfers older than the latest 200: the list comes back empty, so each leg is looked up by id, and
    // those lookups fail until the person asks to retry. Nothing is written: reads only.
    let allowLookups = false;
    await page.route(/\/bff\/api\/v1\/organizations\/[^/]+\/transfers\?limit=200$/, (route) => route.fulfill({ json: [] }));
    await page.route(/\/bff\/api\/v1\/organizations\/[^/]+\/transfers\/[0-9a-f-]{36}$/, (route) => (allowLookups
      ? route.continue()
      : route.fulfill({ status: 503, json: { status: 503, code: "SERVICE_UNAVAILABLE", title: "Service Unavailable" } })));
    await login(page, person, `/app/personnel/comptes/${accounts!.momo}`);
    await page.waitForURL(`**/comptes/${accounts!.momo}`);

    // The app's query client retries a 503 twice before giving up: allow for its backoff.
    const notice = page.getByRole("alert").filter({ hasText: "n'ont pas pu être chargés" });
    await expect(notice).toHaveText(/Les détails d'un virement n'ont pas pu être chargés\..*les montants affichés restent exacts/, { timeout: 30_000 });
    const leg = page.locator('.ps-op[data-transfer="failed"]');
    await expect(leg).toHaveCount(1);
    await expect(leg).toContainText("Virement · détails indisponibles (autre compte, frais)");
    await expect(leg).toContainText(loose("+49 500 FCFA"));
    await expect(page.getByText("Depuis Banque")).toHaveCount(0);
    await expectAccessible(page, "transfer details failed");

    allowLookups = true;
    await notice.getByRole("button", { name: "Réessayer" }).click();
    await expect(page.getByText("Depuis Banque")).toBeVisible();
    await expect(page.locator('.ps-op[data-transfer="ready"]')).toContainText("500 FCFA de frais");
    await expect(notice).toHaveCount(0);
  });

  test("an unknown or malformed account id shows « Compte introuvable »", async ({ page }) => {
    const { person } = sharedLedger();
    await login(page, person, "/app/personnel");
    await page.waitForURL("**/app/personnel");
    for (const id of ["00000000-0000-4000-8000-000000000000", "not-a-uuid"]) {
      await page.goto(`/app/personnel/comptes/${id}`);
      await expect(page.getByRole("heading", { name: "Compte introuvable" })).toBeVisible();
    }
  });
  test("Analyse (P3.5) repeats the backend's month, categories, accounts and days, and opens their operations", async ({ page, browser }) => {
    const problems = watchConsole(page);
    const { person } = sharedLedger();
    await login(page, person, "/app/personnel");
    await page.waitForURL("**/app/personnel");
    // Opened from the navigation: a direct load is first rendered by the server, whose clock is the real one.
    const openAnalysis = async () => {
      await page.getByRole("navigation", { name: "Navigation Personnel" }).getByRole("link", { name: "Analyse" }).click();
      await page.waitForURL("**/app/personnel/analyse");
    };
    await openAnalysis();
    await expect(page.locator(".ps-month").getByRole("heading")).toHaveText("Vous avez gardé 188 850 FCFA ce mois-ci.");
    await expect(page.getByText(/^Dépenses du mois/)).toHaveText(loose("Dépenses du mois : 95 650 FCFA, et 500 FCFA de frais de virement comptés à part."));
    // Categories: the backend's order and totals (P2 ledger), largest first; the excluded airport taxi counts nowhere.
    const categories = page.locator(".ps-flows .ps-flow");
    await expect(categories).toHaveText([
      loose("Famille et solidarité2 opérations32 000 FCFA"), loose("Alimentation4 opérations24 500 FCFA"), loose("Logement1 opération20 000 FCFA"),
      loose("Transport3 opérations9 000 FCFA"), loose("Santé1 opération8 150 FCFA"), loose("Téléphone et internet1 opération2 000 FCFA"),
      loose("Frais de virementcomptés à part, sans catégorie500 FCFA"),
    ]);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const p of PHONES) { await page.setViewportSize(p); await noHorizontalOverflow(page, `analyse ${scheme} ${p.width}`); }
      await expectAccessible(page, `analyse / categories ${scheme}`);
      for (const tab of ["Flux", "Jours"]) {
        await page.getByRole("tab", { name: tab }).click();
        for (const p of PHONES) { await page.setViewportSize(p); await noHorizontalOverflow(page, `analyse ${tab} ${scheme} ${p.width}`); }
        await expectAccessible(page, `analyse / ${tab} ${scheme}`);
      }
      await page.getByRole("tab", { name: "Catégories" }).click();
    }
    await page.emulateMedia({ colorScheme: "light" });

    // A category opens its operations of the month in the history, filtered by the backend.
    await page.getByRole("link", { name: /^Alimentation/ }).click();
    // The running month stops at the browser's today (LEDGER_NOW).
    await page.waitForURL(/historique\?sens=sorties&etat=comptees&categorie=.+&du=2026-12-01&au=2026-12-14/);
    await expect(page.getByRole("status").filter({ hasText: "opération" })).toHaveText("4 opérations");
    await expect(page.getByRole("button", { name: /Catégorie : Alimentation/ })).toBeVisible();

    // Flux: an account's backend totals, then where its money went (days to come are covered by the unit tests: they depend on today).
    await openAnalysis();
    await page.getByRole("tab", { name: "Flux" }).click();
    const bank = page.getByRole("region", { name: "Banque" });
    await expect(bank.locator(".ps-row").first()).toHaveText(loose("Entrées+ 285 000 FCFA"));
    await expect(bank.getByRole("link", { name: /^Famille et solidarité/ })).toBeVisible();

    // Jours: the rent day is the darkest; a day opens its operations.
    await page.getByRole("tab", { name: "Jours" }).click();
    const rent = page.getByRole("button", { name: loose("Mercredi 2 décembre 2026 : dépenses 20 000 FCFA") });
    await expect(rent).toHaveAttribute("data-level", "4");
    await rent.click();
    await page.getByRole("link", { name: "Voir les opérations de ce jour" }).click();
    await page.waitForURL(/historique\?du=2026-12-02&au=2026-12-02/);
    await expect(page.locator(".ps-op")).toHaveText([/Loyer décembre/]);
    expect(problems).toEqual([]);

    // The month's own address, loaded directly on the real date: server and browser render the same page.
    const real = await browser.newContext();
    const direct = await real.newPage();
    const directProblems = watchConsole(direct);
    await login(direct, person, "/app/personnel");
    await direct.goto("/app/personnel/analyse?mois=2026-12");
    await expect(direct.locator(".ps-month").getByRole("heading")).toHaveText("Vous avez gardé 188 850 FCFA ce mois-ci.");
    await expect(direct.locator(".ps-flows .ps-flow")).toHaveCount(7);
    expect(directProblems).toEqual([]);
    await real.close();
  });
  test("Profil (P3.6): identity masked, KORAYA Entreprise apart, sessions, the backend's export, the theme kept", async ({ page }) => {
    const problems = watchConsole(page);
    const { person } = sharedLedger();
    await login(page, person, "/app/personnel");
    await page.waitForURL("**/app/personnel");
    await page.goto("/app/personnel/profil");
    await expect(page.getByRole("heading", { level: 1, name: "Profil" })).toBeVisible();
    const masked = `${person.email.charAt(0)}•••${person.email.slice(person.email.lastIndexOf("@"))} · espace personnel`;
    await expect(page.getByText(masked)).toBeVisible();
    await expect(page.locator(".ps-main")).not.toContainText(person.email);
    await expect(page.getByRole("link", { name: /Vous gérez une activité/ })).toHaveAttribute("href", "/app");
    await expect(page.getByRole("button", { name: /Double authentification\s*désactivée/ })).toBeVisible();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const p of PHONES) { await page.setViewportSize(p); await noHorizontalOverflow(page, `profile ${scheme} ${p.width}`); }
      await expectAccessible(page, `profile ${scheme}`);
    }
    await page.emulateMedia({ colorScheme: "light" });

    // Sessions: this device is marked and cannot be closed from here.
    await page.getByRole("button", { name: /Sessions et appareils/ }).click();
    const sessions = page.getByRole("dialog", { name: "Sessions et appareils" });
    await expect(sessions.getByText("Cet appareil")).toBeVisible();
    await expectAccessible(page, "profile / sessions sheet");
    await page.keyboard.press("Escape");
    await expect(sessions).toHaveCount(0);

    // The second-factor sheet opens on its explanation; nothing is enrolled on this shared person.
    await page.getByRole("button", { name: /Double authentification/ }).click();
    await expect(page.getByRole("dialog", { name: "Double authentification" }).getByRole("button", { name: "Activer la double authentification" })).toBeVisible();
    await expectAccessible(page, "profile / second factor sheet");
    await page.keyboard.press("Escape");

    // Export: the backend's JSON, personal space included.
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Exporter mes données/ }).click()]);
    const exported = JSON.parse(readFileSync(await download.path(), "utf8"));
    expect(exported.personalSpace, "the export carries the personal space").toBeTruthy();

    // Theme: kept on this device across a reload, then set back.
    await page.getByRole("radio", { name: "Sombre" }).check({ force: true });
    await expect(page.locator("[data-space='personal']")).toHaveAttribute("data-personal-theme", "dark");
    await page.reload();
    await expect(page.locator("[data-space='personal']")).toHaveAttribute("data-personal-theme", "dark");
    await expect(page.getByRole("radio", { name: "Sombre" })).toBeChecked();
    await expectAccessible(page, "profile / dark theme chosen");
    await page.getByRole("radio", { name: "Auto" }).check({ force: true });
    await expect(page.locator("[data-space='personal']")).toHaveAttribute("data-personal-theme", "auto");
    expect(problems).toEqual([]);
  });
  test("Finition (P3.7): text at 200 %, a 200 % zoom (180 px) and the keyboard keep every screen usable", async ({ page }) => {
    const { person } = sharedLedger();
    await login(page, person, "/app/personnel");
    await page.waitForURL("**/app/personnel");
    const screens = ["/app/personnel", "/app/personnel/comptes", "/app/personnel/historique", "/app/personnel/analyse", "/app/personnel/profil"];
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    for (const s of screens) {
      // The person's text size doubled (Personnel sizes are in rem): bigger text, no sideways scrolling at 360 px.
      await page.setViewportSize({ width: 360, height: 780 });
      await page.goto(s); await page.waitForLoadState("networkidle");
      const before = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("h1")!).fontSize));
      await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%", "important"));
      expect(await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("h1")!).fontSize)), `${s} text follows the setting`).toBe(before * 2);
      expect(await sideways(), `${s} at 200 % text`).toBeLessThanOrEqual(1);
      // A 200 % page zoom on a 360 px phone is a 180 px wide layout.
      await page.setViewportSize({ width: 180, height: 390 });
      await page.goto(s); await page.waitForLoadState("networkidle");
      expect(await sideways(), `${s} at 180 px`).toBeLessThanOrEqual(1);
      // Keyboard: every focused control is visible and never entirely under the fixed tab bar (WCAG 2.4.7, 2.4.11).
      await page.setViewportSize({ width: 360, height: 780 });
      await page.goto(s); await page.waitForLoadState("networkidle");
      for (let k = 0; k < 40; k++) {
        await page.keyboard.press("Tab");
        const measure = () => page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          const cs = getComputedStyle(el);
          const bar = document.querySelector(".ps-tabbar");
          const under = bar && !bar.contains(el) ? el.getBoundingClientRect().top >= bar.getBoundingClientRect().top - 1 : false;
          const ring = (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== "none";
          return { name: (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 40), under, ring };
        });
        let r = await measure();
        // Safari's engine scrolls to the focused control a moment after focusing it.
        for (let i = 0; r?.under && i < 10; i++) { await page.waitForTimeout(50); r = await measure(); }
        if (!r) continue;
        expect(r.ring, `${s}: focus ring on « ${r.name} »`).toBe(true);
        expect(r.under, `${s}: « ${r.name} » hidden under the tab bar`).toBe(false);
      }
    }
  });
});

test.describe("Personnel — saisir (P3.3)", () => {
  // One seeded person for the whole block (registration is rate-limited). Each test undoes what it records with the
  // toast's « Annuler » (the backend's traced cancellation) and checks the ledger figures are back.
  test.describe.configure({ mode: "serial", timeout: 240_000 });
  let seed: PersonalSeed;
  const pocket = (page: Page, text: string) => page.getByRole("list", { name: "Vos comptes" }).getByRole("link", { name: loose(text) });
  const month = (page: Page) => page.locator(".ps-month .ps-row");
  const openAdd = async (page: Page) => {
    await page.getByRole("button", { name: "Ajouter une opération" }).click();
    return page.getByRole("dialog", { name: "Ajouter une opération" });
  };
  const typeDigits = async (scope: ReturnType<Page["getByRole"]>, digits: string) => {
    for (const d of digits.split(" ")) await scope.getByRole("button", { name: d, exact: true }).click();
  };

  test.beforeAll(() => { seed = seedPersonal(); });

  test("offline (P3.6): the banner says so, a write fails at once and nothing is sent later behind the person's back", async ({ page }) => {
    await login(page, seed.person, "/app/personnel");
    await page.waitForURL("**/app/personnel");
    await expect(pocket(page, "Espèces 18 500 FCFA estimé")).toBeVisible();
    await page.context().setOffline(true);
    await expect(page.getByText("Hors ligne.")).toBeVisible();
    await expectAccessible(page, "home / offline");
    const sheet = await openAdd(page);
    await typeDigits(sheet, "1 0 0 0");
    await sheet.getByLabel("Libellé").fill("Essai hors ligne");
    await sheet.getByRole("button", { name: "Enregistrer la dépense" }).click();
    await expect(sheet.getByText("Pas de connexion au serveur.")).toBeVisible();
    await expect(sheet.getByLabel("Montant saisi")).toHaveText(loose("−1 000 FCFA"));
    await page.context().setOffline(false);
    await expect(page.getByText("Hors ligne.")).toHaveCount(0);
    await page.keyboard.press("Escape");
    // Had the write been held, it would leave now that the network is back: give it the time, then read the backend.
    await page.waitForTimeout(1500);
    await page.reload();
    await expect(pocket(page, "Espèces 18 500 FCFA estimé")).toBeVisible();
    await page.goto("/app/personnel/historique?q=Essai%20hors%20ligne");
    await expect(page.getByText("Aucune opération ne correspond")).toBeVisible();
  });

  test("an expense is saved by the backend, then « Annuler » cancels it and the ledger figures come back", async ({ page }) => {
    const problems = watchConsole(page);
    await login(page, seed.person, "/app/personnel");
    await page.waitForURL("**/app/personnel");
    await expect(pocket(page, "Espèces 18 500 FCFA estimé")).toBeVisible();

    const sheet = await openAdd(page);
    await expect(sheet.getByRole("radio", { name: "Dépense" })).toBeChecked();
    await typeDigits(sheet, "6 5 0 0");
    await expect(sheet.getByLabel("Montant saisi")).toHaveText("−6 500 FCFA");
    await expect(sheet.getByLabel("Compte")).toHaveValue(seed.accounts!.cash);
    // Expense categories only (and « ANY » ones): an income category is not offered.
    await expect(sheet.getByLabel("Catégorie").locator("option", { hasText: "Salaire et revenus" })).toHaveCount(0);
    await sheet.getByLabel("Catégorie").selectOption({ label: "Alimentation" });
    await sheet.getByLabel("Libellé").fill("Marché d'Adawlato");
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const p of PHONES) { await page.setViewportSize(p); await noHorizontalOverflow(page, `add expense ${scheme} ${p.width}`); }
      await expectAccessible(page, `add expense ${scheme}`);
    }
    await page.emulateMedia({ colorScheme: "light" });
    await sheet.getByRole("button", { name: "Enregistrer la dépense" }).click();

    await expect(page.getByText("Dépense enregistrée : −6 500 FCFA")).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await expect(pocket(page, "Espèces 12 000 FCFA estimé")).toBeVisible();
    await expect(month(page).nth(1)).toHaveText(loose("Dépenses − 102 150 FCFA"));

    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(page.getByText("Opération annulée : elle reste dans l'historique, barrée.")).toBeVisible();
    await expect(pocket(page, "Espèces 18 500 FCFA estimé")).toBeVisible();
    await expect(month(page).nth(1)).toHaveText(loose("Dépenses − 95 650 FCFA"));

    // Still visible on the account, marked, counting nowhere.
    await page.goto(`/app/personnel/comptes/${seed.accounts!.cash}`);
    await expect(page.locator(".ps-op[data-status=cancelled]").filter({ hasText: "Marché d'Adawlato" })).toHaveCount(1);
    await expect(page.locator(".ps-account-head .ps-display")).toHaveText("18 500 FCFA");
    expect(problems).toEqual([]);
  });

  test("an income goes to the chosen account; its label falls back to the category", async ({ page }) => {
    const problems = watchConsole(page);
    await login(page, seed.person, "/app/personnel");
    await page.waitForURL("**/app/personnel");
    const sheet = await openAdd(page);
    await sheet.getByRole("radio", { name: "Entrée" }).check();
    await sheet.getByLabel("Compte").selectOption(seed.accounts!.bank);
    await typeDigits(sheet, "1 0 000");
    await expect(sheet.getByLabel("Montant saisi")).toHaveText("+10 000 FCFA");
    await expect(sheet.getByLabel("Catégorie").locator("option", { hasText: "Alimentation" })).toHaveCount(0);
    await sheet.getByLabel("Catégorie").selectOption({ label: "Autres revenus" });
    await expect(sheet.getByText("Vide, il prendra « Autres revenus ».")).toBeVisible();
    await sheet.getByRole("button", { name: "Enregistrer l'entrée" }).click();

    await expect(page.getByText("Entrée enregistrée : +10 000 FCFA")).toBeVisible();
    await expect(pocket(page, "Banque 175 000 FCFA estimé")).toBeVisible();
    await expect(month(page).nth(0)).toHaveText(loose("Entrées + 295 000 FCFA"));
    await expect(page.getByRole("region", { name: "Récemment" }).getByText("Autres revenus", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(pocket(page, "Banque 165 000 FCFA estimé")).toBeVisible();
    await expect(month(page).nth(0)).toHaveText(loose("Entrées + 285 000 FCFA"));
    expect(problems).toEqual([]);
  });

  test("a transfer shows a summary first; the backend's fee is counted apart and leaves with « Annuler »", async ({ page }) => {
    const problems = watchConsole(page);
    await login(page, seed.person, "/app/personnel");
    await page.waitForURL("**/app/personnel");
    const sheet = await openAdd(page);
    await sheet.getByRole("radio", { name: "Virement" }).check();
    await sheet.getByLabel("De", { exact: true }).selectOption(seed.accounts!.bank);
    await sheet.getByLabel("Vers", { exact: true }).selectOption(seed.accounts!.bank);
    await expect(sheet.getByText("Choisissez deux comptes différents.")).toBeVisible();
    await sheet.getByLabel("Vers", { exact: true }).selectOption(seed.accounts!.momo);

    await sheet.getByRole("checkbox", { name: /Des frais ont été retenus/ }).check();
    await sheet.getByRole("button", { name: /Envoyé/ }).click();
    await typeDigits(sheet, "2 0 000");
    await sheet.getByRole("button", { name: /Reçu/ }).click();
    await typeDigits(sheet, "2 1 000");
    await expect(sheet.getByText("Dans une même devise, le montant reçu ne peut pas dépasser le montant envoyé.")).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Vérifier le virement" })).toBeDisabled();
    for (let i = 0; i < 5; i++) await sheet.getByRole("button", { name: "Effacer le dernier chiffre" }).click();
    await typeDigits(sheet, "1 9 5 0 0");
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const p of PHONES) { await page.setViewportSize(p); await noHorizontalOverflow(page, `transfer ${scheme} ${p.width}`); }
      await expectAccessible(page, `transfer ${scheme}`);
    }
    await page.emulateMedia({ colorScheme: "light" });
    await sheet.getByRole("button", { name: "Vérifier le virement" }).click();

    await expect(sheet.locator(".ps-compare .ps-row")).toHaveText([
      loose("De Banque"), loose("Vers Mobile money"), loose("Envoyé 20 000 FCFA"), loose("Reçu 19 500 FCFA"),
      loose("Frais prévus 500 FCFA"), loose("Date Aujourd'hui"),
    ]);
    await expectAccessible(page, "transfer summary");
    await sheet.getByRole("button", { name: "Valider le virement" }).click();

    await expect(page.getByText("Virement enregistré · frais 500 FCFA")).toBeVisible();
    await expect(pocket(page, "Banque 145 000 FCFA estimé")).toBeVisible();
    await expect(pocket(page, "Mobile money 84 350 FCFA estimé")).toBeVisible();
    // Neither income nor expense; only the fee line moves (backend values).
    await expect(month(page)).toHaveText([loose("Entrées + 285 000 FCFA"), loose("Dépenses − 95 650 FCFA"), loose("Frais de virement − 1 000 FCFA")]);

    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(page.getByText("Virement annulé : il reste dans l'historique, barré, avec ses frais.")).toBeVisible();
    await expect(pocket(page, "Banque 165 000 FCFA estimé")).toBeVisible();
    await expect(pocket(page, "Mobile money 64 850 FCFA estimé")).toBeVisible();
    await expect(month(page).nth(2)).toHaveText(loose("Frais de virement − 500 FCFA"));
    expect(problems).toEqual([]);
  });

  test("between two currencies the received amount is asked, no rate and no fee are computed", async ({ page }) => {
    const problems = watchConsole(page);
    await login(page, seed.person, "/app/personnel/comptes");
    await page.waitForURL("**/app/personnel/comptes");
    // An EUR account, through the P3.2 sheet.
    await page.getByRole("button", { name: "Ajouter", exact: true }).click();
    const add = page.getByRole("dialog", { name: "Ajouter un compte" });
    await add.getByRole("radio", { name: "Autre" }).check();
    await add.getByLabel("Nom du compte").fill("Compte en EUR");
    await add.getByLabel("Devise").selectOption("EUR");
    await add.getByRole("button", { name: "Ajouter ce compte" }).click();
    await expect(page.getByText("Compte ajouté : Compte en EUR")).toBeVisible();

    const sheet = await openAdd(page);
    await sheet.getByRole("radio", { name: "Virement" }).check();
    await sheet.getByLabel("De", { exact: true }).selectOption(seed.accounts!.bank);
    await sheet.getByLabel("Vers", { exact: true }).selectOption({ label: "Compte en EUR · EUR" });
    await expect(sheet.getByRole("checkbox", { name: /Des frais ont été retenus/ })).toHaveCount(0);
    await expect(sheet.getByText("Vers un compte en EUR, indiquez ce que vous avez reçu : aucun taux n'est inventé.")).toBeVisible();
    await typeDigits(sheet, "6 5 6 0 0");
    await expect(sheet.getByRole("button", { name: "Vérifier le virement" })).toBeDisabled();
    await sheet.getByRole("button", { name: /Reçu/ }).click();
    await typeDigits(sheet, "1 0 0");
    await expect(sheet.getByRole("button", { name: /Reçu/ })).toContainText(loose("100,00 €"));
    await sheet.getByRole("button", { name: "Vérifier le virement" }).click();
    await expect(sheet.getByText("Frais prévus")).toHaveCount(0);
    await sheet.getByRole("button", { name: "Valider le virement" }).click();
    await expect(page.getByText("Virement enregistré", { exact: true })).toBeVisible();

    // Each currency keeps its own total; nothing is converted. The EUR account has flows but no declared balance, so
    // its total is not invented.
    await expect(page.locator(".ps-total .ps-figure")).toHaveText([loose("182 750 FCFA")]);
    await expect(page.locator(".ps-total").filter({ hasText: "EUR" })).toContainText("Aucun solde déclaré");
    await page.getByRole("link", { name: /Compte en EUR/ }).click();
    await expect(page.getByText("Depuis Banque")).toBeVisible();
    await expect(page.locator(".ps-op").filter({ hasText: "Depuis Banque" })).toContainText(loose("+100,00 €"));
    expect(problems).toEqual([]);
  });
});

test.describe("Personnel — amounts beyond 2^53 − 1, from a real import (lossless reading)", () => {
  // Two imported lines of 2^53 − 1 FCFA (the backend's per-line cap) on a bank account declared at 1 FCFA: the real
  // backend sums them to 18 014 398 509 481 983, which no JavaScript number holds (JSON.parse would give …984).
  test("the home, the accounts and the account page show every digit the backend sent", async ({ page }) => {
    const problems = watchConsole(page);
    const { person, accounts } = seedPersonal("--large-import");
    await page.setViewportSize(PHONES[1]!);
    await login(page, person, "/app/personnel");
    await page.waitForURL((u) => u.pathname === "/app/personnel");

    await expect(page.locator(".ps-display .sr-only")).toHaveText(loose("18 014 398 509 481 983 FCFA"));
    await expect(page.locator(".ps-display [aria-hidden]")).toHaveText(loose("18 014 398 509 481 983 FCFA"));
    await expect(page.locator(".ps-op").filter({ hasText: "Vente terrain A" })).toContainText(loose("+9 007 199 254 740 991 FCFA"));
    await expectAccessible(page, "home / beyond 2^53");
    for (const p of PHONES) { await page.setViewportSize(p); await noHorizontalOverflow(page, `home beyond 2^53 ${p.width}`); }
    await page.setViewportSize(PHONES[1]!);

    await page.goto("/app/personnel/comptes");
    await expect(page.locator(".ps-total .ps-figure")).toHaveText([loose("18 014 398 509 481 983 FCFA")]);
    for (const p of PHONES) { await page.setViewportSize(p); await noHorizontalOverflow(page, `accounts beyond 2^53 ${p.width}`); }
    await page.setViewportSize(PHONES[1]!);

    await page.goto(`/app/personnel/comptes/${accounts!.bank}`);
    await expect(page.locator(".ps-account-head .ps-display")).toHaveText(loose("18 014 398 509 481 983 FCFA"));
    const calc = page.getByRole("region", { name: "Comment ce solde est estimé" });
    await expect(calc).toContainText(loose("1 FCFA"));
    await expect(calc).toContainText(loose("+18 014 398 509 481 982 FCFA"));
    await expect(page.locator(".ps-op").filter({ hasText: /Vente terrain/ })).toHaveCount(2);
    for (const row of await page.locator(".ps-op").filter({ hasText: /Vente terrain/ }).all()) {
      await expect(row).toContainText(loose("+9 007 199 254 740 991 FCFA"));
    }
    expect(await page.locator("main").innerText()).not.toMatch(/481\s?984/);
    await expectAccessible(page, "account / beyond 2^53");
    for (const p of PHONES) { await page.setViewportSize(p); await noHorizontalOverflow(page, `account beyond 2^53 ${p.width}`); }
    expect(problems).toEqual([]);
  });
});

test.describe("Personnel — historique et opération (P3.4)", () => {
  test.describe.configure({ timeout: 300_000 });

  /** The backend's estimate on an account page (it is the only source of the figure). */
  async function estimate(page: Page, accountId: string) {
    await page.goto(`/app/personnel/comptes/${accountId}`);
    return page.locator(".ps-account-head .ps-display");
  }

  test("search and filters are the backend's; correct, edit, exclude, include and unlink go through it", async ({ page }) => {
    const problems = watchConsole(page);
    // Its own ledger: this test changes figures that the shared read-only ledger tests check.
    const { person, accounts } = seedPersonal();
    await login(page, person, "/app/personnel");
    await page.waitForURL("**/app/personnel");

    // From the home to the history: every row of the ledger, both legs of each transfer.
    await page.getByRole("link", { name: "Tout l'historique" }).click();
    await page.waitForURL("**/app/personnel/historique");
    await expect(page.getByRole("heading", { level: 1, name: "Historique" })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "opérations" })).toHaveText("18 opérations");
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const p of PHONES) { await page.setViewportSize(p); await noHorizontalOverflow(page, `history ${scheme} ${p.width}`); }
      await expectAccessible(page, `history ${scheme}`);
    }
    await page.emulateMedia({ colorScheme: "light" });

    // Filters are sent to the backend and kept in the URL.
    await page.getByLabel("État").selectOption({ label: "Exclues des totaux" });
    await expect(page).toHaveURL(/etat=exclues/);
    await expect(page.getByRole("status").filter({ hasText: "opération" })).toHaveText("1 opération");
    await expect(page.locator(".ps-op")).toHaveText([/Taxi aéroport/]);
    await page.getByLabel("État").selectOption({ label: "Toutes" });
    await page.getByLabel("Rechercher").fill("taxi");
    await expect(page).toHaveURL(/q=taxi/);
    await expect(page.getByRole("status").filter({ hasText: "opérations" })).toHaveText("3 opérations");
    await page.getByRole("radio", { name: "Entrées" }).check({ force: true });
    await expect(page.getByText("Aucune opération ne correspond")).toBeVisible();
    await page.getByRole("button", { name: "Effacer les filtres" }).click();
    await expect(page).toHaveURL(/\/historique$/);

    // Imported line: corrected, never edited. The line stays, excluded; the backend's estimate follows the correction.
    await expect(await estimate(page, accounts!.momo)).toHaveText(loose("64 850 FCFA"));
    await page.goto("/app/personnel/historique?q=Taxi-moto%20B%C3%A8");
    await page.getByRole("link", { name: /Taxi-moto Bè/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Taxi-moto Bè" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Modifier" })).toHaveCount(0);
    for (const p of PHONES) { await page.setViewportSize(p); await noHorizontalOverflow(page, `operation ${p.width}`); }
    await expectAccessible(page, "operation / imported");
    await page.getByRole("button", { name: "Corriger" }).click();
    await page.getByLabel("Montant (FCFA)").fill("3500");
    await page.getByLabel("Motif").fill("Montant mal lu sur le relevé");
    await expectAccessible(page, "operation / correct form");
    await page.getByRole("button", { name: "Enregistrer la correction" }).click();
    await expect(page.getByText(/Exclue des totaux : « Montant mal lu sur le relevé »/)).toBeVisible();
    await page.getByRole("link", { name: "Voir la correction" }).click();
    await expect(page.getByText("Elle corrige une ligne importée, restée intacte.", { exact: false })).toBeVisible();
    await expect(page.locator(".ps-op-head .ps-display")).toHaveText(loose("−3 500 FCFA"));
    await expect(await estimate(page, accounts!.momo)).toHaveText(loose("64 350 FCFA"));

    // Declared operation: edited with If-Match; the old value stays in its history.
    await expect(await estimate(page, accounts!.cash)).toHaveText(loose("18 500 FCFA"));
    await page.goto("/app/personnel/historique?q=March%C3%A9%20de%20B%C3%A8");
    await page.getByRole("link", { name: /Marché de Bè/ }).click();
    await page.getByRole("button", { name: "Modifier" }).click();
    await page.getByLabel("Montant (FCFA)").fill("6500");
    await page.getByLabel("Motif (facultatif)").fill("Ticket retrouvé");
    await page.getByRole("button", { name: "Enregistrer la modification" }).click();
    const history = page.getByRole("region", { name: "Historique" });
    await expect(history.getByText(loose("Montant : −6 000 FCFA → −6 500 FCFA"))).toBeVisible();
    await expect(history.getByText(/Motif : « Ticket retrouvé »/)).toBeVisible();
    await expect(await estimate(page, accounts!.cash)).toHaveText(loose("18 000 FCFA"));

    // Exclude with a reason, then include again: the estimate leaves and comes back, from the backend each time.
    await page.goto("/app/personnel/historique?q=Boulangerie");
    await page.getByRole("link", { name: /Boulangerie du quartier/ }).click();
    await page.getByRole("button", { name: "Exclure des totaux" }).click();
    await page.getByLabel("Motif").fill("Payée par un ami");
    await page.getByRole("button", { name: "Exclure", exact: true }).click();
    await expect(page.getByText(/Exclue des totaux : « Payée par un ami »/)).toBeVisible();
    await expect(await estimate(page, accounts!.cash)).toHaveText(loose("21 500 FCFA"));
    await page.goBack();
    await page.getByRole("button", { name: "Réintégrer" }).click();
    await page.getByRole("form", { name: "Réintégrer" }).getByRole("button", { name: "Réintégrer" }).click();
    await expect(page.getByRole("button", { name: "Exclure des totaux" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Historique" }).getByText("Réintégrée dans les totaux")).toBeVisible();
    await expect(await estimate(page, accounts!.cash)).toHaveText(loose("18 000 FCFA"));

    // A transfer leg is unlinked, not excluded: both operations stay and now count as income and expense.
    await page.goto(`/app/personnel/historique?compte=${accounts!.cash}&sens=entrees`);
    await page.getByRole("link", { name: /Depuis Banque/ }).click();
    await expect(page.getByRole("button", { name: "Exclure des totaux" })).toHaveCount(0);
    await expectAccessible(page, "operation / transfer leg");
    await page.getByRole("button", { name: "Délier le virement" }).click();
    await page.getByRole("button", { name: "Délier", exact: true }).click();
    await expect(page.getByRole("button", { name: "Délier le virement" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Exclure des totaux" })).toBeVisible();
    await page.goto("/app/personnel");
    await expect(page.locator(".ps-month .ps-row").first()).toHaveText(loose("Entrées + 320 000 FCFA"));
    expect(problems).toEqual([]);
  });

  test("an unknown or malformed operation id says « introuvable »", async ({ page }) => {
    const { person } = seedPersonal("--large-import");
    await login(page, person, "/app/personnel");
    await page.waitForURL("**/app/personnel");
    for (const id of ["pas-un-id", "00000000-0000-4000-8000-000000000000"]) {
      await page.goto(`/app/personnel/operations/${id}`);
      await expect(page.getByRole("heading", { level: 1, name: "Opération introuvable" })).toBeVisible();
    }
  });
});

test.describe("Personnel — conflit de version et fermeture du compte (P3.6)", () => {
  test.describe.configure({ timeout: 300_000 });
  test("a change made elsewhere is refused (If-Match), the entry kept; then the account is closed and its space erased", async ({ page, browser }) => {
    const problems = watchConsole(page);
    const { person } = seedPersonal();
    await login(page, person, "/app/personnel");
    await page.waitForURL("**/app/personnel");
    await page.goto("/app/personnel/historique?q=March%C3%A9%20de%20B%C3%A8");
    await page.getByRole("link", { name: /Marché de Bè/ }).click();
    await page.waitForURL(/\/app\/personnel\/operations\//);
    const url = page.url();
    await page.getByRole("button", { name: "Modifier" }).click();
    await page.getByLabel("Libellé").fill("Marché de Bè, légumes");

    // Meanwhile, another device (its own session) changes the same operation.
    const other = await browser.newContext();
    await other.clock.setSystemTime(LEDGER_NOW);
    const second = await other.newPage();
    await login(second, person, "/app/personnel");
    await second.goto(url);
    await second.getByRole("button", { name: "Modifier" }).click();
    await second.getByLabel("Libellé").fill("Marché de Bè (autre appareil)");
    await second.getByRole("button", { name: "Enregistrer la modification" }).click();
    await expect(second.getByRole("heading", { level: 1, name: "Marché de Bè (autre appareil)" })).toBeVisible();
    await other.close();

    await page.getByRole("button", { name: "Enregistrer la modification" }).click();
    await expect(page.getByText("Cette opération a changé ailleurs.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Marché de Bè (autre appareil)" })).toBeVisible();
    await expect(page.getByLabel("Libellé")).toHaveValue("Marché de Bè, légumes");
    await expectAccessible(page, "operation / version conflict");
    await page.getByRole("button", { name: "Enregistrer la modification" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Marché de Bè, légumes" })).toBeVisible();

    // Closure: refused without the exact phrase, then done by the backend; the person can no longer sign in.
    await page.goto("/app/personnel/profil");
    await page.getByRole("button", { name: /Fermer mon compte/ }).click();
    const sheet = page.getByRole("dialog", { name: "Fermer votre compte" });
    await sheet.getByLabel("Mot de passe").fill(person.password);
    await sheet.getByLabel("Recopiez « FERMER MON COMPTE »").fill("fermer");
    await expect(sheet.getByRole("button", { name: "Fermer définitivement mon compte" })).toBeDisabled();
    await expectAccessible(page, "profile / close account sheet");
    await sheet.getByLabel("Recopiez « FERMER MON COMPTE »").fill("fermer mon compte");
    await sheet.getByRole("button", { name: "Fermer définitivement mon compte" }).click();
    await page.waitForURL((u) => u.pathname === "/" && u.searchParams.get("account") === "closed");
    await page.goto("/login");
    await page.getByLabel("Adresse e-mail").fill(person.email);
    await page.getByLabel("Mot de passe").fill(person.password);
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page.getByText(/Identifiants incorrects/)).toBeVisible();
    expect(problems).toEqual([]);
  });
});
