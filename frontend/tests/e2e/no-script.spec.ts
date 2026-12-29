import { expect, test, type Page } from "@playwright/test";

// A form sent before the scripts have loaded falls back to the browser's own submission. It must never put what was
// typed in the address, where it would stay in the history and in server logs. Fictional values only.
test.beforeEach(async ({ page }) => {
  // The page is displayed, its script files have not arrived: a slow or cut connection.
  await page.route(/\/_next\/static\/.*\.js/, (route) => route.abort());
});

const EMAIL = "sans-script@example.com";
const PASSWORD = "phrase-fictive-sans-script";

async function expectNothingInAddress(page: Page, submit: string) {
  const urls: string[] = [];
  page.on("request", (r) => urls.push(r.url()));
  const [sent] = await Promise.all([
    page.waitForRequest((r) => r.isNavigationRequest()),
    page.getByRole("button", { name: submit }).click(),
  ]);
  await page.waitForLoadState();
  expect(sent.method()).toBe("POST");
  for (const url of [page.url(), ...urls]) {
    expect(decodeURIComponent(url)).not.toContain(PASSWORD);
    expect(decodeURIComponent(url)).not.toContain(EMAIL);
  }
  // The person gets the page back, with its destination kept, and can start again.
  expect((await sent.response())?.status()).toBe(200);
  await expect(page.getByRole("button", { name: submit })).toBeVisible();
}

test("signing in before the scripts load keeps the credentials out of the address", async ({ page }) => {
  await page.goto("/login?next=%2Fapp%2Fpersonnel");
  await page.locator('input[name="email"]').fill(EMAIL);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await expectNothingInAddress(page, "Se connecter");
  expect(new URL(page.url()).searchParams.get("next")).toBe("/app/personnel");
});

test("signing up before the scripts load keeps the credentials out of the address", async ({ page }) => {
  await page.goto("/register");
  await page.locator('input[name="email"]').fill(EMAIL);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('input[name="confirm"]').fill(PASSWORD);
  await expectNothingInAddress(page, "Créer le compte");
});
