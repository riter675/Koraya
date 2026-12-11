import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

// Screenshot tour of every screen (not a test suite): `npx playwright test -c playwright.capture.config.ts`.
// Public pages come from CAPTURE_PUBLIC_BASE (the live site); the signed-in workspace from the local stack.
export default defineConfig({
  ...base,
  testDir: "tests/capture",
  timeout: 300_000,
  reporter: [["list"]],
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1440, height: 900 } } }],
});
