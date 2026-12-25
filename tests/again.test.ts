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
    const all: TestCase[] = [one(["sum-1"]), one(["sum-10"]), one(["is 1"], ["@slow"]), one(["is 10"]), one(["of a card", "sum-1"]), one(["-5 is refused"]), one(["Paid"]), one(["not paid"]), one(["Save"]), one(["save"])];
    const line = (test: TestCase): string => ["", "web", "pay.proof.ts", ...test.titlePath().slice(3), ...test.tags].join(" ");
    for (const each of all) {
      const said: string = commandOf(each, at("proof.config.ts")).split("--grep")[1]!.slice(1).replaceAll("'", "");
      const between = /^\/(.*)\/$/.exec(said);
      const grep: RegExp = between ? new RegExp(between[1]!) : new RegExp(said, "i");
      expect(all.filter((other) => grep.test(line(other))), said).toEqual([each]);
    }
    expect(commandOf(all[5]!, at("proof.config.ts"))).toContain("--grep='-5 is refused'");
  });

  it("writes a path as the pattern Playwright takes it for", () => {
    expect(commandOf(test("paid"), { ...at("playwright.config.ts"), file: join(process.cwd(), "flows/[team]/pay.proof.ts") })).toContain("'flows/\\[team\\]/pay.proof.ts'");
  });

  it("is exact when the run had read only some tests of the file", () => {
    process.argv.push("--grep", "sum");
    expect(commandOf(test("sum-1"), at("playwright.config.ts"))).toBe("npx playwright test flows/pay.proof.ts --project web --grep 'pay\\.proof\\.ts sum-1$'");
    process.argv.splice(-2);
  });

  it("calls a flow in a folder by its path in the project", () => {
    vi.stubEnv(calledAs, "npm run prove --");
    const one = { ...test("paid"), parent: { project: () => ({ name: "web", testDir: join(process.cwd(), "flows/web") }) } } as unknown as TestCase;
    expect(commandOf(one, { ...at("proof.config.ts"), file: join(process.cwd(), "flows/web/shop/pay.proof.ts") })).toBe("npm run prove -- shop/pay --grep paid");
  });

  it("says it the way it was called", () => {
    vi.stubEnv(calledAs, "npm run prove --\n--against\nstaging");
    expect(commandOf(test("paid"), at("proof.config.ts"))).toBe("npm run prove -- pay --against staging --grep paid");
  });
});
