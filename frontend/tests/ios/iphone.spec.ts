import { expect, test, type Page } from "@playwright/test";
import { expectAccessible, login, seed, watchConsole } from "../e2e/helpers";
import { LANDSCAPE, PORTRAIT, seedPersonal, settled, simulateInsets, simulateKeyboard, smallTargets } from "./support";

const KEYBOARD = 336;
const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test("the viewport reaches the edges and zoom stays allowed", async ({ page }) => {
  for (const path of ["/", "/login"]) {
    await page.goto(path);
    const content = await page.locator('meta[name="viewport"]').getAttribute("content");
    expect(content).toContain("viewport-fit=cover");
    expect(content).not.toMatch(/user-scalable=no|maximum-scale/);
  }
  const icon = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  expect((await page.request.get(icon!)).status()).toBe(200);
});

test("Entreprise: the shortcut bar and notifications clear the home indicator", async ({ page }) => {
  const s = seed();
  await login(page, s.owner);
  await page.goto(`/app/${s.orgId}`);
  await settled(page);
  await simulateInsets(page, PORTRAIT);
  const height = page.viewportSize()!.height;
  const bar = await box(page, ".k-shortcuts"), entry = await box(page, ".k-shortcuts a");
  // The bar floats: it stops where the home indicator starts.
  expect(Math.round(bar.y + bar.height)).toBe(height - PORTRAIT.bottom);
  expect(entry.y + entry.height).toBeLessThanOrEqual(height - PORTRAIT.bottom + 1);
  const toastBottom = await page.locator(".k-toasts").evaluate((e) => parseFloat(getComputedStyle(e).bottom));
  expect(toastBottom).toBeGreaterThanOrEqual(height - bar.y);
  // The end of the page scrolls clear of the bar.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const last = await page.locator("#main > :last-child").evaluate((e) => e.getBoundingClientRect().bottom);
  expect(last).toBeLessThanOrEqual(bar.y);
});

test("Entreprise: the drawer holds the focus, locks the page and closes", async ({ page }) => {
  const s = seed();
  await login(page, s.owner);
  await page.goto(`/app/${s.orgId}`);
  await settled(page);
  const open = page.getByRole("button", { name: "Ouvrir la navigation" });
  await open.click();
  const drawer = page.getByRole("dialog", { name: "Navigation" });
  await expect(drawer).toBeVisible();
  await simulateInsets(page, PORTRAIT);
  expect(await smallTargets(page, "dialog.k-drawer")).toEqual([]);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).toBe("hidden");
  expect(await page.evaluate(() => document.activeElement?.closest("dialog") !== null)).toBe(true);
  const out = (await drawer.getByRole("button", { name: "Se déconnecter" }).boundingBox())!;
  expect(out.y + out.height).toBeLessThanOrEqual(page.viewportSize()!.height - PORTRAIT.bottom);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(open).toBeFocused();
  await open.click();
  await page.mouse.click(page.viewportSize()!.width - 8, 400); // the dimmed page beside it
  await expect(drawer).toBeHidden();
  await open.click();
  await drawer.getByRole("link", { name: "Budgets" }).click();
  await page.waitForURL("**/budgets");
  await expect(drawer).toBeHidden();
  await page.goBack();
  await page.waitForURL(new RegExp(`${s.orgId}$`));
});

test("landscape: content clears the notch and the whole drawer can be reached", async ({ page }) => {
  await page.setViewportSize({ width: 852, height: 393 });
  const clear = async (label: string) => {
    await simulateInsets(page, LANDSCAPE);
    const under = await page.evaluate((x) => [...document.querySelectorAll("h1, h2, p, a, button, input, label")].filter((e) => {
      const b = e.getBoundingClientRect();
      return b.width > 1 && b.height > 1 && !e.closest(".sr-only, [aria-hidden=true], [class*='scale-[']") && (b.left < x - 14 || b.left > innerWidth - x);
    }).map((e) => `${e.tagName} ${(e.textContent ?? "").trim().slice(0, 30)}`), LANDSCAPE.x);
    expect(under, `under the notch on ${label}`).toEqual([]);
  };
  for (const path of ["/", "/entreprise", "/login"]) { await page.goto(path); await settled(page); await clear(path); }
  const s = seed();
  await login(page, s.owner);
  await page.goto(`/app/${s.orgId}`);
  await settled(page);
  await clear("overview");
  await page.getByRole("button", { name: "Ouvrir la navigation" }).click();
  const last = page.getByRole("dialog", { name: "Navigation" }).getByRole("button", { name: "Se déconnecter" });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 1 });
  await page.getByRole("dialog", { name: "Navigation" }).getByRole("link", { name: "Fournisseurs" }).click();
  await page.waitForURL("**/suppliers");
});

test("a dialog keeps its actions above the keyboard", async ({ page }) => {
  const s = seed();
  await login(page, s.owner);
  await page.goto(`/app/${s.orgId}/suppliers`);
  await settled(page);
  await page.getByRole("button", { name: /^Actions pour/ }).first().click();
  await page.getByRole("menuitem", { name: "Modifier" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nom").focus();
  await simulateKeyboard(page, KEYBOARD);
  const visible = page.viewportSize()!.height - KEYBOARD;
  const save = (await dialog.getByRole("button", { name: "Enregistrer" }).boundingBox())!;
  expect(save.y + save.height).toBeLessThanOrEqual(visible);
  expect((await dialog.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  await dialog.getByLabel("Notes").scrollIntoViewIfNeeded();
  await expect(dialog.getByLabel("Notes")).toBeInViewport();
  // A small change of height is a browser bar, not a keyboard.
  await simulateKeyboard(page, 60);
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--k-keyboard"))).toBe("0px");
});

test("Personnel: the sheet follows the keyboard, its handle can be dragged, dark ground reaches the edges", async ({ page }) => {
  test.setTimeout(240_000);
  const { person } = seedPersonal();
  await login(page, person, "/app/personnel");
  await page.waitForURL("**/app/personnel");
  await settled(page);
  await simulateInsets(page, PORTRAIT);
  const tab = await box(page, ".ps-tab");
  expect(tab.y + tab.height).toBeLessThanOrEqual(page.viewportSize()!.height - PORTRAIT.bottom + 1);
  await page.getByRole("button", { name: "Ajouter une opération" }).click();
  const sheet = page.getByRole("dialog");
  await page.waitForTimeout(400);
  await simulateKeyboard(page, KEYBOARD);
  const b = (await sheet.boundingBox())!;
  expect(Math.round(b.y + b.height)).toBe(page.viewportSize()!.height - KEYBOARD);
  expect(b.y).toBeGreaterThanOrEqual(0);
  await simulateKeyboard(page, 0);
  const grip = page.locator(".ps-grabber");
  expect(await grip.evaluate((e) => getComputedStyle(e).touchAction)).toBe("none");
  const g = (await grip.boundingBox())!;
  // 18 px under the drawn bar still holds the handle.
  await page.mouse.move(g.x + g.width / 2, g.y + g.height + 18);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2, g.y + 220, { steps: 6 });
  await page.mouse.up();
  await expect(sheet).toBeHidden();
  await page.context().addCookies([{ name: "koraya-personal-theme", value: "dark", url: test.info().project.use.baseURL! }]);
  await page.reload();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe("rgb(12, 33, 27)");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0c211b");
  await expectAccessible(page, "personnel home, dark, WebKit");
});

test("touch targets reach 44 px", async ({ page }) => {
  const s = seed();
  await page.goto("/login");
  expect(await smallTargets(page), "/login").toEqual([]);
  await login(page, s.owner);
  for (const path of ["", "/transactions", "/budgets", "/reports", "/sources", "/audit", "/suppliers"]) {
    await page.goto(`/app/${s.orgId}${path}`);
    await settled(page);
    expect(await smallTargets(page), path || "overview").toEqual([]);
  }
});

test("the overview renders once: no hydration error on repeated cold loads", async ({ page, browser }) => {
  const s = seed();
  await login(page, s.owner);
  const storageState = await page.context().storageState();
  const base = test.info().project.use.baseURL!;
  for (let round = 0; round < 4; round++) {
    await Promise.all([0, 1, 2].map(async () => {
      const context = await browser.newContext({ storageState, locale: "fr-FR", timezoneId: "Africa/Lome" });
      const p = await context.newPage();
      const problems = watchConsole(p);
      await p.goto(`${base}/app/${s.orgId}`);
      await expect(p.getByText("Flux net", { exact: false }).first()).toBeVisible();
      await p.waitForTimeout(300);
      expect(problems).toEqual([]);
      await context.close();
    }));
  }
});
