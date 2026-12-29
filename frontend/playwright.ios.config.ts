import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

// The iPhone checks run in WebKit, Safari's engine: npx playwright install webkit, then npm run e2e:ios.
// They do not replace a pass on a real iPhone: WebKit on a computer has no notch, no Safari bars and no iOS keyboard, so
// those are simulated (docs/frontend/IPHONE.md lists what only a device can show).
const APP = Number(process.env.E2E_PORT ?? 3100);
const RELAY = APP + 1;
const BASE = `http://localhost:${RELAY}`;
const iphone = { ...devices["iPhone 15"], deviceScaleFactor: 2 };
const size = (width: number, height: number) => ({ ...iphone, viewport: { width, height }, screen: { width, height } });

export default defineConfig({
  ...base,
  testDir: "tests",
  outputDir: "test-results/ios",
  use: { baseURL: BASE, trace: "retain-on-failure", locale: "fr-FR", timezoneId: "Africa/Lome" },
  projects: [
    { name: "iphone-compact", testMatch: /ios\/layout\.spec\.ts/, use: size(320, 568) },
    { name: "iphone-standard", testMatch: /ios\/.*\.spec\.ts/, use: size(393, 852) },
    { name: "iphone-large", testMatch: /ios\/layout\.spec\.ts/, use: size(440, 956) },
    // The existing journeys, unchanged, in Safari's engine at desktop width (their own viewports still apply).
    { name: "safari-journeys", testMatch: /e2e\/.*\.spec\.ts/, testIgnore: /responsive\.spec\.ts/, use: { ...devices["Desktop Safari"] } },
  ],
  webServer: [
    { command: `npx next start --port ${APP}`, url: `http://localhost:${APP}/login`, reuseExistingServer: false, timeout: 120_000, env: { KORAYA_PUBLIC_ORIGIN: `http://localhost:${APP}` } },
    { command: `node tests/ios/http-relay.mjs ${RELAY} ${APP}`, port: RELAY, reuseExistingServer: false, timeout: 30_000 },
  ],
});
