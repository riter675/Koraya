import { defineConfig, devices } from "@playwright/test";

// E2E against the production build and the local docker compose backend (synthetic data only).
// Uses the locally installed Chrome (channel "chrome"): no browser download.
const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: BASE, channel: "chrome", trace: "retain-on-failure", locale: "fr-FR", timezoneId: "Africa/Lome" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome" }, testIgnore: /responsive\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"], channel: "chrome" }, testMatch: /responsive\.spec\.ts/ },
  ],
  webServer: {
    command: `npx next start --port ${PORT}`,
    url: `${BASE}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
    // The CSRF origin check must match the port the tests use.
    env: { KORAYA_PUBLIC_ORIGIN: BASE },
  },
});
