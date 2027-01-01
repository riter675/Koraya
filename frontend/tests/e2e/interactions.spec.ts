import { expect, test, type Page } from "@playwright/test";
import { chooseAction, expectAccessible, login, seed, watchConsole } from "./helpers";

// Frosted surfaces and the reusable gestures (docs/frontend/DESIGN_SYSTEM.md, "Glass" and "Motion"), in the real pages.
const stamp = Date.now().toString(36);
const blurOf = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).backdropFilter);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function addSupplier(page: Page, name: string) {
  await page.getByRole("button", { name: "Nouveau fournisseur" }).click();
  const form = page.getByRole("dialog", { name: "Nouveau fournisseur" });
  await form.getByLabel("Nom").fill(name);
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(form).toBeHidden();
}

test("contextual menu: pointer, keyboard, focus and never cut by the table", async ({ page }) => {
  const problems = watchConsole(page);
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}/suppliers`);
  const name = `Imprimerie ${stamp}`;
  await addSupplier(page, name);
  const button = page.getByRole("button", { name: `Actions pour ${name}` });
  const menu = page.getByRole("menu", { name: `Actions pour ${name}` });
  for (const size of [{ width: 1280, height: 800 }, { width: 360, height: 740 }]) {
    await page.setViewportSize(size);
    await button.scrollIntoViewIfNeeded();
    await button.click();
    await expect(menu).toBeVisible();
    // Every action is whole and on top, even for the last row of a table that scrolls.
    for (const item of await menu.getByRole("menuitem").all()) {
      expect(await item.evaluate((el) => {
        const b = el.getBoundingClientRect();
        return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight && el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
      })).toBe(true);
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(button).toBeFocused();
  }
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("menuitem", { name: "Modifier" })).toBeFocused();
  await expectAccessible(page, "suppliers / contextual menu");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  // The dialog it opens gives the focus back to the menu button when it is declined.
  const dialog = page.getByRole("dialog", { name: "Archiver le fournisseur" });
  await dialog.getByRole("button", { name: "Annuler" }).click();
  await expect(button).toBeFocused();
  await chooseAction(page, name, "Archiver");
  await dialog.getByRole("button", { name: "Archiver", exact: true }).click();
  await expect(button).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("menu inside a dialog: Escape closes the menu, not the dialog", async ({ page }) => {
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}/transactions`);
  await page.getByRole("button", { name: "Catégories" }).click();
  const dialog = page.getByRole("dialog", { name: "Catégories" });
  const button = dialog.getByRole("button", { name: /^Actions pour / }).first();
  await button.click();
  await expect(dialog.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("menu")).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(button).toBeFocused();
});

test("switch and search: same state for the eye, the keyboard and the address", async ({ page }) => {
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}/suppliers`);
  const archived = page.getByRole("switch", { name: "Inclure les archivés" });
  await archived.focus();
  await page.keyboard.press("Space");
  await expect(archived).toBeChecked();
  await expect(page).toHaveURL(/archived=true/);
  await page.getByText("Inclure les archivés").click();
  await expect(page).not.toHaveURL(/archived=/);

  const form = page.getByRole("search");
  const box = page.getByRole("searchbox", { name: "Rechercher" });
  const width = () => form.evaluate((el) => el.getBoundingClientRect().width);
  const rest = await width();
  await box.focus();
  await expect.poll(width).toBeGreaterThan(rest + 100);
  await box.fill("zzz");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=zzz/);
  await page.getByRole("heading", { level: 1 }).click();
  expect(await width()).toBeGreaterThan(rest + 100); // an active search stays in full view
  await page.getByRole("button", { name: "Vider le champ" }).click();
  await expect(page).not.toHaveURL(/q=/);
  await expect(box).toBeFocused();
});

test("badges say what is waiting, and only that", async ({ page }) => {
  const s = seed();
  let unread = 3;
  await page.route("**/bff/api/v1/me/notifications", (r) => r.fulfill({ json: { unread, items: [] } }));
  await login(page, s.owner, `/app/${s.orgId}`);
  const link = page.getByRole("link", { name: "Rappels, 3 non lus" });
  await expect(link.locator(".k-count")).toHaveText("3");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Ouvrir la navigation, 3 rappels non lus" })).toBeVisible();
  unread = 0;
  await page.reload();
  await expect(page.getByRole("button", { name: "Ouvrir la navigation", exact: true })).toBeVisible();
  await expect(page.locator(".k-count")).toHaveCount(0);
});

test("glass: frosted bars and panes, still ground behind figures, and plain surfaces when asked", async ({ page, context }) => {
  const s = seed();
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, s.owner, `/app/${s.orgId}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  for (const bar of ["header.k-glass-shell", "nav.k-glass-bar"]) expect(await blurOf(page, bar)).toContain("blur(");
  // Panes that hold figures are glass over the estuary, which stays where it is while the page scrolls.
  const grounds = () => page.locator(".k-panel").evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  const opaque = /^(rgb\(|color\(srgb [\d.]+ [\d.]+ [\d.]+\))/;
  expect((await grounds()).length).toBeGreaterThan(0);
  for (const g of await grounds()) expect(g).not.toMatch(opaque);
  expect(await blurOf(page, ".k-panel")).toContain("blur(");
  expect(await page.locator(".k-ground").evaluate((el) => getComputedStyle(el, "::before").position)).toBe("fixed");

  await page.emulateMedia({ contrast: "more" });
  for (const bar of ["header.k-glass-shell", "nav.k-glass-bar", ".k-panel"]) expect(await blurOf(page, bar)).toBe("none");
  for (const g of await grounds()) expect(g).toMatch(opaque);
  await page.emulateMedia({ contrast: "no-preference" });
  await context.addCookies([{ name: "koraya-theme", value: "contraste", url: page.url() }]);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await blurOf(page, "nav.k-glass-bar")).toBe("none");
  await expectAccessible(page, "overview / high contrast");
});

test("reduced motion: nothing springs, turns or slides", async ({ page }) => {
  const s = seed();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await login(page, s.owner, `/app/${s.orgId}/suppliers`);
  await expect(page.getByRole("switch")).toBeVisible();
  const longest = await page.evaluate(() => {
    type Timed = CSSStyleDeclaration & { animationTimeline?: string };
    const ms = (v: string) => Math.max(...v.split(",").map((x) => parseFloat(x) * (x.includes("ms") ? 1 : 1000)));
    return Math.max(...[...document.querySelectorAll("*")].flatMap((el) => [null, "::before", "::after"].map((p) => { const c: Timed = getComputedStyle(el, p); return Math.max(ms(c.transitionDuration), (c.animationTimeline ?? "auto") === "auto" && c.animationName !== "none" ? ms(c.animationDuration) : 0); })));
  });
  expect(longest).toBeLessThanOrEqual(1);
});

test("nothing jumps while a page loads", async ({ page }) => {
  const s = seed();
  await login(page, s.owner, `/app/${s.orgId}`);
  for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    for (const path of ["", "/transactions", "/expenses", "/reports", "/sources"]) {
      await page.goto(`/app/${s.orgId}${path}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      const shift = await page.evaluate(() => new Promise<number>((done) => {
        let total = 0;
        new PerformanceObserver((l) => { for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) total += e.value; }).observe({ type: "layout-shift", buffered: true });
        setTimeout(() => done(total), 200);
      }));
      expect.soft(shift, `${size.width}px ${path || "overview"}`).toBeLessThan(0.1);
    }
  }
});
