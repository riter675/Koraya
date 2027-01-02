import { expect, test } from "@playwright/test";
import { expectAccessible, login, seed, watchConsole } from "./helpers";

const SITE = [
  { path: "/", h1: "D’où vient ce chiffre ?", photos: 4 },
  { path: "/personnel", h1: "Personnel", photos: 1 },
  { path: "/entreprise", h1: "Entreprise", photos: 1 },
  { path: "/fonctionnalites", h1: "De l’import au rapport.", photos: 0 },
  { path: "/transparence", h1: "Le doute se voit.", photos: 0 },
  { path: "/securite", h1: "Vos données, sous contrôle.", photos: 0 },
  { path: "/mentions-legales", h1: "Mentions légales", photos: 0 },
  { path: "/confidentialite", h1: "Confidentialité", photos: 0 },
  { path: "/conditions", h1: "Conditions générales", photos: 0 },
];

for (const { path, h1, photos } of SITE) {
  test(`public page ${path} is accessible and loads its photographs`, async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto(path);
    // A line break in the title counts as a space.
    await expect.poll(() => page.getByRole("heading", { level: 1 }).evaluate((e: HTMLElement) => e.innerText.replace(/\s+/g, " ").trim())).toBe(h1);
    // Photographs: explicit dimensions (no layout shift) and a description.
    const images = page.locator("main img[src^='/photos/']:visible");
    await expect(images).toHaveCount(photos);
    for (const img of await images.all()) {
      expect(await img.getAttribute("alt")).toBeTruthy();
      expect(Number(await img.getAttribute("height"))).toBeGreaterThan(0);
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);
    }
    await expect(page.getByRole("contentinfo").getByText("KORAYA n’exécute aucun paiement et ne détient aucun fonds.")).toBeVisible();
    await expect(page.getByRole("contentinfo").getByText("Aperçus d’interface : données fictives.")).toBeVisible();
    await expectAccessible(page, path);
    expect(problems).toEqual([]);
  });
}

test("public home names the three marks and leads to both products", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Vos relevés, vos livres et vos dépenses, enfin d’accord.").filter({ visible: true })).toBeVisible();
  for (const mark of ["Importé", "Déclaré", "Estimé"]) await expect(page.getByRole("heading", { level: 3, name: mark })).toBeVisible();
  await expect(page.getByText("Ce n’est jamais un solde certifié.")).toBeVisible();
  // Only the opening photograph loads at once.
  await expect(page.locator("main img[loading='eager']")).toHaveCount(1);
  await expect(page.getByRole("img", { name: /marchande de tissus/ })).toHaveAttribute("loading", "lazy");
  await page.getByRole("link", { name: "Pour moi" }).click();
  await expect(page).toHaveURL(/\/personnel$/);
  await page.goBack();
  await page.getByRole("link", { name: "Pour mon entreprise" }).click();
  await expect(page).toHaveURL(/\/entreprise$/);
  // Addresses shared before the dedicated pages existed.
  for (const id of ["personnel", "entreprise", "securite"]) {
    await page.goto(`/#${id}`);
    await expect(page.locator(`#${id}`)).toBeInViewport();
  }
});

test("on a phone the first screen is complete and the home holds on it", async ({ page }) => {
  // Most visitors never scroll: what KORAYA does, both products and the account must be there at once, clear of the bar.
  for (const [width, height] of [[320, 568], [360, 640], [390, 664], [412, 700], [412, 793], [440, 956]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const main = page.getByRole("main");
    for (const name of ["Pour moi", "Pour mon entreprise"]) await expect(main.getByRole("link", { name }), `${name} at ${width}x${height}`).toBeInViewport({ ratio: 1 });
    await expect(main.getByRole("link", { name: "Créer un compte" }).first()).toBeInViewport({ ratio: 1 });
    await expect(main.getByText("Suivez votre argent et celui de votre entreprise.")).toBeInViewport({ ratio: 1 });
    const bar = (await page.locator(".k-site-bar").boundingBox())!;
    const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    expect(title.y - (bar.y + bar.height), `title under the bar at ${width}x${height}`).toBeGreaterThanOrEqual(24);
  }
  // One screen, then the footer.
  await page.setViewportSize({ width: 412, height: 793 });
  await page.goto("/");
  expect((await page.getByRole("contentinfo").boundingBox())!.y).toBeLessThanOrEqual(793);
  await expectAccessible(page, "phone home");
});

test("on a phone the rest of the home slides sideways, by hand, and every pane fits", async ({ page }) => {
  const panes = [["KORAYA", "Suivez votre argent"], ["Trois marques", "jamais certifié"], ["Personnel", "Notez ce qui entre"], ["Entreprise", "enfin d’accord"], ["Ce que KORAYA ne fait pas", "n’exécute aucun paiement"]] as const;
  for (const [width, height] of [[320, 568], [360, 640], [412, 793]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const row = page.locator("[data-slides]");
    for (const [i, [label, text]] of panes.entries()) {
      await page.getByRole("button", { name: `${label}, ${i + 1} sur 5` }).click();
      const pane = row.locator("> div").nth(i);
      await expect(pane).toBeInViewport({ ratio: 0.99 });
      await expect(pane).toContainText(text);
      await expect(page.getByRole("button", { name: `${label}, ${i + 1} sur 5` })).toHaveAttribute("aria-current", "true");
      // Nothing is cut inside the pane.
      expect(await pane.evaluate((e) => { const r = e.getBoundingClientRect(); return [...e.querySelectorAll("h2, p, a")].filter((t) => { const b = t.getBoundingClientRect(); return b.left < r.left || b.right > r.right + 1 || b.top < r.top || b.bottom > r.bottom + 1; }).length; }), `${label} at ${width}`).toBe(0);
    }
  }
  // It waits for the visitor: nothing moves by itself.
  await page.goto("/");
  await page.waitForTimeout(2_500);
  expect(await page.locator("[data-slides]").evaluate((e) => e.scrollLeft)).toBe(0);
  // Links inside a pane work, and the old addresses still lead to their subject.
  await page.getByRole("button", { name: "Trois marques, 2 sur 5" }).click();
  await page.getByRole("link", { name: "Comment lire un montant" }).click();
  await expect(page).toHaveURL(/\/transparence#marques$/);
  await page.goto("/#entreprise");
  await expect(page.locator("[data-slide='entreprise']")).toBeInViewport({ ratio: 0.99 });
  await expectAccessible(page, "phone home, Entreprise pane");
});

test("dedicated pages keep the product's limits and announce fictional data", async ({ page }) => {
  await page.goto("/transparence");
  await expect(page.getByText("Compte d’exemple, chiffres fictifs")).toBeVisible();
  for (const limit of ["N’exécute aucun paiement et ne détient aucun fonds.", "Ne se connecte pas à votre banque : vous importez vos relevés.", "Ne convertit ni n’additionne des devises différentes."]) {
    await expect(page.getByRole("listitem").filter({ hasText: limit })).toBeVisible();
  }
  await page.goto("/personnel");
  await expect(page.getByText("Extraits d’interface simplifiés, données fictives.")).toBeVisible();
  await page.goto("/entreprise");
  await expect(page.getByText("Extrait d’interface simplifié, données fictives.")).toBeVisible();
  await expect(page.getByRole("img", { name: /couturière travaille/ })).toHaveAttribute("width", "1600");
  await page.goto("/fonctionnalites");
  for (const step of ["Importer", "Rapprocher", "Approuver", "Piloter"]) await expect(page.getByRole("heading", { level: 2, name: step })).toBeVisible();
  await expect(page.getByText("Extraits d’interface simplifiés, données fictives.")).toBeVisible();
  await page.goto("/securite");
  for (const control of ["Sessions protégées", "Sept rôles", "Journal d’audit", "Clés d’API limitées", "Webhooks signés", "Vos données"]) await expect(page.getByRole("term").filter({ hasText: control })).toBeVisible();
});

test("the trial and the draft legal texts are announced as such", async ({ page }) => {
  for (const path of ["/mentions-legales", "/confidentialite", "/conditions"]) {
    await page.goto(path);
    await expect(page.getByText("Projet de texte, version d’essai")).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Ce qui reste à compléter avant l’ouverture" })).toBeVisible();
    // An unfilled placeholder of the drafts must never reach the page.
    expect(await page.getByRole("main").innerText()).not.toMatch(/[[\]]/);
  }
  await page.goto("/personnel");
  await expect(page.getByText("Version d’essai", { exact: true })).toBeVisible();
  await page.goto("/register");
  await expect(page.getByRole("main").getByRole("link", { name: "Confidentialité" })).toHaveAttribute("href", "/confidentialite");
  await expect(page.getByRole("main").getByRole("link", { name: "Conditions générales" })).toHaveAttribute("href", "/conditions");
});

test("header and footer links open their page", async ({ page }) => {
  for (const landmark of ["Site", "Pied de page"]) {
    await page.goto("/transparence");
    const links = await page.getByRole("navigation", { name: landmark }).getByRole("link").evaluateAll((a) => a.map((e) => [e.textContent!, new URL((e as HTMLAnchorElement).href).pathname] as const));
    expect(links.length).toBe(landmark === "Site" ? 4 : 10);
    for (const [name, path] of links) {
      await page.goto("/transparence");
      await page.getByRole("navigation", { name: landmark }).getByRole("link", { name, exact: true }).click();
      await expect(page).toHaveURL((u) => u.pathname === path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
  }
});

test("a visitor with a session goes back to the application", async ({ page }) => {
  await login(page, seed().owner);
  await page.goto("/");
  await expect(page.getByRole("banner").getByRole("link", { name: "Se connecter" })).toHaveCount(0);
  await page.getByRole("banner").getByRole("link", { name: "Mon espace" }).click();
  await expect(page).toHaveURL(/\/app/);
});

test("phone menu works with the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const opener = page.getByRole("button", { name: "Menu" });
  await opener.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("dialog", { name: "Menu" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("link", { name: "Créer un compte" })).toBeInViewport();
  await expectAccessible(page, "phone menu");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(opener).toBeFocused();
  await opener.click();
  await menu.getByRole("link", { name: "Transparence" }).click();
  await expect(page).toHaveURL(/\/transparence$/);
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("public pages fit every width and nothing covers their text", async ({ page }) => {
  for (const width of [320, 390, 640, 834, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const { path } of SITE) {
      await page.goto(path);
      // The layout clips sideways overflow, so text and controls are checked one by one.
      const outside = await page.evaluate(() => [...document.querySelectorAll("main :is(h1,h2,h3,p,a,dt,dd,li), header a, header button, footer :is(a,p)")]
        .filter((e) => !e.closest("[aria-hidden], dialog, [data-slides]") && e.getClientRects().length > 0)
        .filter((e) => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; }).map((e) => e.textContent!.slice(0, 40)));
      expect(outside, `${path} at ${width}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} at ${width}`).toBeLessThanOrEqual(0);
      // Both ends of the first line of each text must be reachable: an excerpt or a photograph on top would be hit instead.
      const covered = await page.evaluate(() => [...document.querySelectorAll("main :is(h1,h2,h3,p,a,dt,dd), header a, header button")]
        .filter((e) => !e.closest("[aria-hidden], dialog") && e.getClientRects().length > 0)
        .filter((e) => {
          e.scrollIntoView({ block: "center", behavior: "instant" });
          const range = document.createRange(); range.selectNodeContents(e);
          const r = [...range.getClientRects()].find((b) => b.width > 4)!;
          return [r.left + 2, r.right - 2].some((x) => { const hit = document.elementFromPoint(x, r.top + r.height / 2); return !hit || !(e.contains(hit) || hit.contains(e)) || hit.matches("main, section"); });
        }).map((e) => e.textContent!.slice(0, 40)));
      expect(covered, `${path} at ${width}`).toEqual([]);
      const wrapped = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("header a, header button")].filter((e) => !e.closest("dialog") && e.offsetHeight > 48).map((e) => e.textContent));
      expect(wrapped, `header of ${path} at ${width}`).toEqual([]);
    }
  }
});

test("text over the opening photograph keeps its contrast", async ({ page }) => {
  // axe cannot judge text over an image: hide the text, then compare its colour with the pixels actually behind it.
  for (const [width, height] of [[320, 568], [360, 640], [390, 844], [834, 1112], [1024, 768], [1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.locator("main img").first().evaluate((e: HTMLImageElement) => e.decode());
    const texts = await page.evaluate(() => {
      const photo = document.querySelector(".k-site-veil")!.getBoundingClientRect();
      return [...document.querySelectorAll("h1, h1 ~ div p, header a, header button")].flatMap((e) => {
        const r = document.createRange(); r.selectNodeContents(e);
        return [...r.getClientRects()].filter((b) => b.width > 1 && b.left >= 0 && b.right <= innerWidth && b.top < photo.bottom && b.bottom <= innerHeight && getComputedStyle(e).backgroundColor === "rgba(0, 0, 0, 0)")
          .map((b) => ({ name: e.textContent!, large: parseFloat(getComputedStyle(e).fontSize) >= 24, color: getComputedStyle(e).color, x: b.x, y: b.y, w: b.width, h: b.height }));
      });
    });
    expect(texts.length).toBeGreaterThan(2);
    await page.evaluate(() => { for (const e of document.querySelectorAll<HTMLElement>("h1, h1 ~ div p, header *")) e.style.visibility = "hidden"; });
    const shot = (await page.screenshot({ scale: "css" })).toString("base64"); // one pixel per CSS pixel, as the text boxes
    const failures = await page.evaluate(async ({ shot, texts }) => {
      const bytes = Uint8Array.from(atob(shot), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const canvas = Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height });
      const g = canvas.getContext("2d")!;
      g.drawImage(bitmap, 0, 0);
      const lum = (c: ArrayLike<number>) => [0.2126, 0.7152, 0.0722].reduce((s, k, i) => { const v = c[i]! / 255; return s + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
      return texts.map((t) => {
        const ink = lum(t.color.match(/[\d.]+/g)!.map(Number));
        const px = g.getImageData(t.x, t.y, t.w, t.h).data;
        const ratios: number[] = [];
        for (let i = 0; i < px.length; i += 4) { const l = lum(px.slice(i, i + 3)); ratios.push((Math.max(l, ink) + 0.05) / (Math.min(l, ink) + 0.05)); }
        ratios.sort((a, b) => a - b);
        // The darkest or lightest hundredth is left out: single grains of the wall, not what a letter sits on.
        return { name: t.name, ratio: ratios[Math.floor(ratios.length / 100)]!, min: t.large ? 3 : 4.5 };
      });
    }, { shot, texts });
    expect(failures.filter((f) => f.ratio < f.min), `contrast at ${width}`).toEqual([]);
  }
});

test("account closure notice", async ({ page }) => {
  await page.goto("/?account=closed");
  await expect(page.getByRole("status").filter({ hasText: "Votre compte a été fermé" })).toBeVisible();
});

for (const path of ["/login", "/register", "/forgot-password"]) {
  test(`auth page ${path} is accessible`, async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto(path);
    await expectAccessible(page, path);
    expect(problems).toEqual([]);
  });
}

test("workspace requires a session", async ({ page }) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login\?next=%2Fapp/);
});
