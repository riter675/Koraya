import { expect, test, type Page } from "@playwright/test";
import { expectAccessible, login, seed, watchConsole } from "./helpers";

test.describe.configure({ mode: "serial" });

/** The theme cards are labels around visually hidden radios: click the card, as a person would. */
const pick = (page: Page, name: string) => page.locator("label", { hasText: name }).click();

test("themes: the preview applies at once, survives a reload, and dark themes stay accessible", async ({ page }) => {
  const s = seed();
  const problems = watchConsole(page);
  await login(page, s.owner, "/app/account");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "signature");
  await pick(page, "Koraya Nuit");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "nuit");
  await expect(page.getByText("Thème « Koraya Nuit » appliqué sur cet appareil.")).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "nuit");
  await expect(page.getByRole("radio", { name: /Koraya Nuit/ })).toBeChecked();
  await expectAccessible(page, "account (nuit)");
  await page.goto(`/app/${s.orgId}/expenses`);
  await expectAccessible(page, "expenses (nuit)");
  // Keyboard: arrow keys move through the theme radios.
  await page.goto("/app/account");
  await page.getByRole("radio", { name: /Koraya Nuit/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "sahel");
  await pick(page, "Graphite");
  await page.goto(`/app/${s.orgId}`);
  await expectAccessible(page, "overview (graphite)");
  // The public page keeps the brand look whatever the workspace theme.
  await page.goto("/");
  await expect(page.locator("[data-theme='signature']").first()).toBeVisible();
  await page.goto("/app/account");
  await pick(page, "Koraya Signature");
  expect(problems).toEqual([]);
});

test("tour: offered once, follows the role, pauses and resumes from the help page", async ({ page, context }) => {
  const s = seed();
  await context.clearCookies({ name: "koraya-tour" });
  await login(page, s.approver, `/app/${s.orgId}`, { tour: true });
  const invite = page.getByRole("complementary", { name: "Visite guidée" });
  await expect(invite).toBeVisible();
  await invite.getByRole("button", { name: "Commencer la visite" }).click();
  const card = page.getByRole("dialog", { name: "Bienvenue dans KORAYA" });
  await expect(card).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bienvenue dans KORAYA" })).toBeFocused();
  await card.getByRole("button", { name: "Suivant" }).click();
  await expect(page.getByRole("dialog", { name: "Vue d'ensemble" })).toBeVisible();
  await expect(page.locator("[data-tour-active]")).toHaveAttribute("data-tour", "nav-overview");
  await expectAccessible(page, "tour step");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Vue d'ensemble" })).toHaveCount(0);
  await expect(page.locator("[data-tour-active]")).toHaveCount(0);
  // Not offered again on the next page.
  await page.goto(`/app/${s.orgId}/expenses`);
  await expect(invite).toHaveCount(0);
  // Resume from the help page, at the step where it was closed.
  await page.goto(`/app/help?org=${s.orgId}`);
  await page.getByRole("button", { name: "Reprendre à l'étape 2" }).click();
  await expect(page.getByRole("dialog", { name: "Vue d'ensemble" })).toBeVisible();
  await page.getByRole("button", { name: "Passer la visite" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto(`/app/help?org=${s.orgId}`);
  await expect(page.getByRole("button", { name: "Revoir la visite" })).toBeVisible();
});
