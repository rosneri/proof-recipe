import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root: string = new URL("..", import.meta.url).pathname;
const skill: string = readFileSync(`${root}skills/install-proof-recipe/SKILL.md`, "utf8");
const pkg = JSON.parse(readFileSync(`${root}package.json`, "utf8")) as { scripts: Record<string, string> };

describe("the install-proof-recipe skill", () => {
  it("has a name and a description in its front matter", () => {
    const head: string = skill.split("---")[1] ?? "";
    expect(head).toMatch(/^name: install-proof-recipe$/m);
    expect(head).toMatch(/^description: .{20,300}$/m);
  });

  it("only names npm scripts that exist", () => {
    for (const [, script] of skill.matchAll(/npm run ([a-z-]+)/g)) expect(pkg.scripts).toHaveProperty(script ?? "");
  });

  it("only names repo files that exist", () => {
    const paths: string[] = [...skill.matchAll(/`((?:examples|docs|flows|scripts)\/[\w./-]+\.(?:ts|md))`/g)].map((m) => m[1] ?? "");
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) expect(existsSync(`${root}${path}`), path).toBe(true);
  });

  it("keeps proof material out of the product repo", () => {
    expect(skill).toMatch(/never goes into the product repo/i);
  });
});
