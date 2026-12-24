import { defineConfig } from "@playwright/test";

/** What only a real browser can show: that the tool leaves the app alone, and what it writes. */
const chromium: string | undefined = process.env.PROOF_CHROMIUM;

export default defineConfig({
  testDir: "./browser",
  testMatch: /.*\.spec\.ts/,
  outputDir: "../test-results/browser",
  timeout: 60_000,
  reporter: [["list"]],
  use: { launchOptions: chromium ? { executablePath: chromium } : {} },
});
