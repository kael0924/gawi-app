// End-to-end checks against a running dev server (`pnpm dev`): web on :3000, API on :3001, local Postgres.
// Each spec signs up its own throwaway accounts, so specs can run side by side. Uses the installed Chrome.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.spec\.mjs/,
  globalSetup: "./e2e/warm-up.mjs",
  timeout: 10 * 60_000,
  workers: Number(process.env.E2E_WORKERS ?? 3),
  reporter: [["list"]],
  outputDir: "./test-results",
  use: { channel: "chrome" },
});
