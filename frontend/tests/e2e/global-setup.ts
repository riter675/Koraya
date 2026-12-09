import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import type { FullConfig } from "@playwright/test";

/** Seeds one synthetic organization through the BFF; credentials stay in test-results/ (gitignored). */
export default async function globalSetup(config: FullConfig) {
  const base = config.projects[0]!.use.baseURL!;
  const out = execFileSync(process.execPath, ["tests/integration/seed-demo.mjs", base], { encoding: "utf8", timeout: 120_000 });
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/seed.json", out);
}
