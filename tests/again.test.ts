import type { TestCase } from "@playwright/test/reporter";
import { afterEach, describe, expect, it, vi } from "vitest";
import { join } from "node:path";
import { calledAs, commandOf } from "../src/again";

const test = (...titles: string[]): TestCase => ({ titlePath: () => ["", "web", "pay.proof.ts", ...titles], parent: { project: () => ({ name: "web" }) } }) as unknown as TestCase;
const at = (config: string) => ({ file: join(process.cwd(), "flows/pay.proof.ts"), flow: "pay", configFile: join(process.cwd(), config) });

describe("the command that records one proof again", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("names the proof in Playwright's own words, quoted for a shell", () => {
    expect(commandOf(test("it's paid (€5)", "card"), at("proof.config.ts"))).toBe(
      `npx playwright test flows/pay.proof.ts --config proof.config.ts --project web --grep 'it'\\''s paid \\(€5\\) card'`,
    );
    expect(commandOf(test("paid"), at("playwright.config.ts"))).toBe("npx playwright test flows/pay.proof.ts --project web --grep paid");
  });

  it("says it the way it was called", () => {
    vi.stubEnv(calledAs, "npm run prove --\n--against\nstaging");
    expect(commandOf(test("paid"), at("proof.config.ts"))).toBe("npm run prove -- pay --against staging --grep paid");
  });
});
