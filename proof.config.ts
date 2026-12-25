import { defineConfig, devices } from "@playwright/test";
import { people } from "./flows/people";
import type { ProofOptions } from "./src/proof";

const baseURL: string = process.env.PROOF_BASE_URL ?? "http://localhost:3000";
const chromium: string | undefined = process.env.PROOF_CHROMIUM;

const desktop = { width: 1280, height: 720 };
const phone = { width: 390, height: 844 };

export default defineConfig<ProofOptions>({
  testDir: "./flows",
  testMatch: /.*\.proof\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  // Playwright empties this folder when a run starts, so two runs at once must not share it.
  outputDir: `./test-results/${process.env.PROOF_RUN ?? "run"}`,
  reporter: [["list"], ["./src/reporter.ts", { out: "out" }]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    launchOptions: chromium ? { executablePath: chromium } : {},
    trace: "off",
    screenshot: "off",
    video: "off",
    signedIn: people,
  },
  projects: [
    {
      name: "web",
      testDir: "./flows/web",
      use: { viewport: desktop, recordingSize: desktop },
    },
    {
      name: "web-phone",
      testDir: "./flows/web",
      use: { viewport: phone, recordingSize: phone, isMobile: true, hasTouch: true },
    },
    { name: "selftest", testDir: "./flows/selftest", use: { recordingSize: desktop } },
  ],
});
