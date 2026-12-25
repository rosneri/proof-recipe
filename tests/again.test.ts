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

  it("finds this proof and no other of the file", () => {
    const suite = { project: () => ({ name: "web" }), allTests: () => all };
    const one = (titles: string[], tags: string[] = []): TestCase => ({ titlePath: () => ["", "web", "pay.proof.ts", ...titles], tags, parent: suite }) as unknown as TestCase;
    const all: TestCase[] = [one(["sum-1"]), one(["sum-10"]), one(["is 1"], ["@slow"]), one(["is 10"]), one(["of a card", "sum-1"]), one(["-5 is refused"]), one(["Paid"]), one(["not paid"])];
    const line = (test: TestCase): string => ["", "web", "pay.proof.ts", ...test.titlePath().slice(3), ...test.tags].join(" ");
    for (const each of all) {
      const grep: string = commandOf(each, at("proof.config.ts")).split("--grep")[1]!.slice(1).replaceAll("'", "");
      expect(all.filter((other) => new RegExp(grep, "gi").test(line(other))), grep).toEqual([each]);
    }
    expect(commandOf(all[5]!, at("proof.config.ts"))).toContain("--grep='-5 is refused'");
  });

  it("writes a path as the pattern Playwright takes it for", () => {
    expect(commandOf(test("paid"), { ...at("playwright.config.ts"), file: join(process.cwd(), "flows/[team]/pay.proof.ts") })).toContain("'flows/\\[team\\]/pay.proof.ts'");
  });

  it("says it the way it was called", () => {
    vi.stubEnv(calledAs, "npm run prove --\n--against\nstaging");
    expect(commandOf(test("paid"), at("proof.config.ts"))).toBe("npm run prove -- pay --against staging --grep paid");
  });
});
