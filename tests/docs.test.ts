import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { withParts } from "../scripts/reference-parts";
import { commands } from "../src/cli/main";
import { settings } from "../src/settings";

const root: string = new URL("..", import.meta.url).pathname;
const read = (path: string): string => readFileSync(join(root, path), "utf8");
const pages: string[] = ["README.md", "CONTRIBUTING.md", "AGENTS.md", "docs/reference.md", "docs/run-format.md", "docs/agent-instructions.md", "skills/install-proof-recipe/SKILL.md"];
/** For someone who uses the package, and has no clone. */
const forUsers: string[] = ["README.md", "docs/reference.md", "docs/agent-instructions.md", "skills/install-proof-recipe/SKILL.md"];
const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string>; files: string[] };

/** What GitHub makes of a heading. */
function anchorsIn(page: string): string[] {
  return [...read(page).matchAll(/^#+ (.+)$/gm)].map(([, heading]) => heading!.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-"));
}

describe("the docs", () => {
  it("list every command, option, variable and ending as the code has them (run `npm run reference`)", () => {
    expect(read("docs/reference.md")).toBe(withParts(read("docs/reference.md")));
  });

  it("list every setting, reporter option and call", () => {
    const reference: string = read("docs/reference.md");
    for (const setting of settings) expect(reference, setting).toContain(`\`${setting}\``);
    const options: string = /export interface ProofReporterOptions \{([\s\S]*?)\n\}/.exec(read("src/reporter.ts"))![1]!;
    for (const [, name] of options.matchAll(/^ {2}(\w+)\?:/gm)) expect(reference, name).toContain(`\`${name}\``);
    const calls: string = /export interface Proof \{([\s\S]*?)\n\}/.exec(read("src/narrator.ts"))![1]!;
    for (const [, name] of calls.matchAll(/^ {2}(\w+)(?=[(<:])/gm)) expect(reference, name).toContain(`proof.${name}(`);
  });

  it.each(pages)("%s links to what is there", (page) => {
    for (const [, target] of read(page).matchAll(/\]\((?!https?:)([^)]+)\)/g)) {
      const [path = "", anchor] = target!.split("#");
      const file: string = path === "" ? page : join(dirname(page), path);
      expect(existsSync(join(root, file)), `${page}: ${target}`).toBe(true);
      if (anchor !== undefined) expect(anchorsIn(file), `${page}: ${target}`).toContain(anchor);
    }
  });

  it.each(forUsers)("%s has only commands and options that exist", (page) => {
    const flags = new Set(commands.flatMap((each) => each.flags.map((flag) => `--${flag.name}`)));
    const text: string = read(page);
    for (const [, name, rest] of text.matchAll(/(?:proof-recipe|npm run) (init|prove|update|export|search)\b([^`\n#]*)/g)) {
      expect(commands.map((each) => each.name)).toContain(name);
      const own = new Set([...commands.find((each) => each.name === name)!.flags.map((flag) => `--${flag.name}`), "--help"]);
      for (const [flag] of rest!.matchAll(/--[a-z][\w-]*/g)) expect([...own], `${page}: ${name} ${flag}`).toContain(flag);
    }
    // Scripts of a clone mean nothing in someone's own repo.
    for (const [, script] of text.matchAll(/npm run ([a-z:-]+)/g)) expect(page === "README.md" ? ["prove", "selftest"] : ["prove"], `${page}: npm run ${script}`).toContain(script);
    expect(flags.size).toBeGreaterThan(10);
  });

  it("name only files that the package has", () => {
    const published = (path: string): boolean => pkg.files.some((each) => path === each || path.startsWith(`${each}/`) || (each === "examples/*.ts" && /^examples\/[\w-]+\.ts$/.test(path)));
    for (const page of forUsers) {
      for (const [, path] of read(page).matchAll(/`(?:node_modules\/proof-recipe\/)?((?:examples|docs|skills)\/[\w./-]*)`/g)) {
        expect(existsSync(join(root, path!)), `${page}: ${path}`).toBe(true);
        expect(published(path!.replace(/\/$/, "")), `${page}: ${path}`).toBe(true);
      }
    }
  });

  it("have npm scripts that exist, for whoever works on the tool", () => {
    for (const page of ["CONTRIBUTING.md", "AGENTS.md"]) for (const [, script] of read(page).matchAll(/npm run ([a-z:-]+)/g)) expect(pkg.scripts).toHaveProperty([script!]);
  });
});

describe("the install-proof-recipe skill", () => {
  const skill: string = read("skills/install-proof-recipe/SKILL.md");

  it("has a name and a description in its front matter", () => {
    const head: string = skill.split("---")[1] ?? "";
    expect(head).toMatch(/^name: install-proof-recipe$/m);
    expect(head).toMatch(/^description: .{20,300}$/m);
  });

  it("keeps runs and passwords out of git", () => {
    expect(skill).toMatch(/runs, kept sign-ins and passwords never go into git/);
  });
});
