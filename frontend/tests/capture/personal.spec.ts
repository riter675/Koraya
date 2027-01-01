import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { test } from "@playwright/test";
import { login } from "../e2e/helpers";

// Personnel tour, with the fictional ledger of December 2026 (same clock as tests/e2e/personal.spec.ts).
const OUT = process.env.CAPTURE_DIR ?? "test-results/captures";
const VIEWPORT = process.env.CAPTURE_VIEWPORT?.match(/^(\d+)x(\d+)$/);
if (VIEWPORT) test.use({ viewport: { width: Number(VIEWPORT[1]), height: Number(VIEWPORT[2]) } });

test("Personnel (local stack, demo data)", async ({ page, context }) => {
  await context.clock.setSystemTime(new Date("2026-12-14T12:00:00Z"));
  mkdirSync(OUT, { recursive: true });
  const base = test.info().project.use.baseURL!;
  const s = JSON.parse(execFileSync(process.execPath, ["tests/integration/seed-personal.mjs", base], { encoding: "utf8", timeout: 200_000 }));
  await login(page, s.person, "/app/personnel");
  const paths: [string, string][] = [["60-personnel-accueil", ""], ["61-personnel-comptes", "/comptes"], ["62-personnel-historique", "/historique"], ["63-personnel-analyse", "/analyse"], ["64-personnel-profil", "/profil"]];
  for (const [name, path] of paths) {
    const res = await page.goto(`/app/personnel${path}`);
    if (res?.status() !== 200) { console.log(name, res?.status()); continue; }
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  }
});
