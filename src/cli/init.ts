import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { createInterface } from "node:readline/promises";
import { exits, Mistake } from "../mistake.js";
import { configFrom, isFound } from "./home.js";
import { readArgs, type Command } from "./args.js";

export const initCommand: Command = {
  name: "init",
  usage: "[<folder>] [options]",
  says: "Sets proofs up in your repo: a proof folder with a config and a first flow, and a prove script in package.json. It lists the changes first and touches nothing else.",
  flags: [
    { name: "url", takes: "<address>", says: "Where your app runs; guessed from package.json when left out" },
    { name: "dry-run", says: "Only list the changes" },
    { name: "yes", short: "y", says: "Don't ask before making them" },
  ],
  more: ["It asks before it changes anything, unless there is no terminal to ask in."],
  examples: ["proof-recipe init", "proof-recipe init e2e/proof --url http://localhost:5173"],
};

interface Change {
  path: string;
  /** What is done there, in a few words. */
  what: string;
  text: string;
}

interface Package {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  packageManager?: string;
}

/** Where the app of a repo like this usually runs. */
function usualAddress({ dependencies, devDependencies, scripts = {} }: Package): string {
  const has = (name: string): boolean => name in { ...dependencies, ...devDependencies };
  const [, port] = /(?:--port[ =]|-p |PORT=)(\d{2,5})/.exec([scripts.dev, scripts.start].join(" ")) ?? [];
  const usual: string = has("next") || has("nuxt") || has("react-scripts") ? "3000" : has("astro") ? "4321" : has("@angular/core") ? "4200" : has("expo") ? "8081" : has("vite") ? "5173" : "3000";
  return `http://localhost:${port ?? usual}`;
}

const configText = (url: string): string => `import { defineConfig, devices } from "@playwright/test";
import type { ProofOptions } from "proof-recipe";

export default defineConfig<ProofOptions>({
  testDir: "./flows",
  testMatch: /.*\\.proof\\.ts/,
  workers: 1,
  timeout: 120_000,
  reporter: [["list"], ["proof-recipe/reporter"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.PROOF_BASE_URL || ${JSON.stringify(url)},
    launchOptions: process.env.PROOF_CHROMIUM ? { executablePath: process.env.PROOF_CHROMIUM } : {},
    // Who starts signed in. A flow then opens them by name: await actors.open("member").
    // signedIn: {
    //   member: {
    //     account: process.env.PROOF_MEMBER_EMAIL ?? "",
    //     async signIn(page) {
    //       await page.goto("/sign-in");
    //       await page.getByLabel("Email").fill(process.env.PROOF_MEMBER_EMAIL ?? "");
    //       await page.getByLabel("Password").fill(process.env.PROOF_MEMBER_PASSWORD ?? "");
    //       await page.getByRole("button", { name: "Sign in" }).click();
    //       await page.waitForURL("**/home");
    //     },
    //   },
    // },
  },
});
`;

const flowText = `import { expect, test } from "proof-recipe";

test("the first page opens", async ({ actors, proof }) => {
  const visitor = await actors.open("visitor");

  await proof.step("Open the first page");
  await visitor.goto("/");
  await proof.check("It has a title", expect(visitor).toHaveTitle(/\\S/));
});
`;

const ignored = ["out/", ".auth/", "test-results/", "*.replaced/"];

/** The file with the lines it lacks at its end. */
function withLines(path: string, lines: string[]): string | undefined {
  const before: string = existsSync(path) ? readFileSync(path, "utf8") : "";
  const has = new Set(before.split(/\r?\n/).map((each) => each.trim().replace(/^\//, "").replace(/\/$/, "")));
  const missing: string[] = lines.filter((each) => !has.has(each.replace(/\/$/, "")));
  if (missing.length === 0) return undefined;
  return `${before}${before === "" || before.endsWith("\n") ? "" : "\n"}${missing.join("\n")}\n`;
}

/** package.json with one more script. Only that line is new: the rest keeps its look. */
export function withScript(text: string, name: string, command: string): string {
  const eol: string = text.includes("\r\n") ? "\r\n" : "\n";
  const [, indent = "  "] = /^\{\r?\n([ \t]+)"/.exec(text) ?? [];
  const parsed = JSON.parse(text) as Package;
  const line = `${JSON.stringify(name)}: ${JSON.stringify(command)}`;
  const scripts: RegExpExecArray | null = new RegExp(`(^|\\n)${indent}"scripts"\\s*:\\s*\\{`).exec(text);
  const filled: boolean = Object.keys(parsed.scripts ?? {}).length > 0;
  const next: string = scripts
    ? `${text.slice(0, scripts.index + scripts[0].length)}${eol}${indent}${indent}${line}${filled ? "," : `${eol}${indent}`}${filled ? text.slice(scripts.index + scripts[0].length) : text.slice(scripts.index + scripts[0].length).replace(/^\s*/, "")}`
    : `${JSON.stringify({ ...parsed, scripts: { [name]: command } }, null, indent)}${text.endsWith("\n") ? "\n" : ""}`;
  // Whatever its look was, what it says has to be this.
  const right = { ...parsed, scripts: { ...parsed.scripts, [name]: command } };
  const sorted = (value: Package): string => JSON.stringify([Object.entries(value.scripts ?? {}).sort(), { ...value, scripts: undefined }]);
  try {
    if (sorted(JSON.parse(next) as Package) === sorted(right)) return next;
  } catch {
    // It is written in a way this doesn't know.
  }
  return `${JSON.stringify(right, null, indent)}${eol}`;
}

/** Whether this config is the one the command finds from here. */
function isTheOne(config: string, from: string): boolean {
  try {
    return configFrom(from) === config;
  } catch {
    return false;
  }
}

function packageAbove(from: string): string | undefined {
  for (let folder = from, last = ""; folder !== last; last = folder, folder = dirname(folder)) {
    if (existsSync(join(folder, "package.json"))) return join(folder, "package.json");
  }
  return undefined;
}

function managerOf(folder: string, { packageManager }: Package): "npm" | "pnpm" | "yarn" | "bun" {
  const named: string | undefined = packageManager?.split("@")[0];
  if (named === "pnpm" || named === "yarn" || named === "bun" || named === "npm") return named;
  for (let at = folder, last = ""; at !== last; last = at, at = dirname(at)) {
    if (existsSync(join(at, "pnpm-lock.yaml"))) return "pnpm";
    if (existsSync(join(at, "yarn.lock"))) return "yarn";
    if (existsSync(join(at, "bun.lock")) || existsSync(join(at, "bun.lockb"))) return "bun";
    if (existsSync(join(at, "package-lock.json"))) return "npm";
  }
  return "npm";
}

/** What is still to be installed for a proof to run there. */
function missingFrom(folder: string): string[] {
  const { resolve: find } = createRequire(join(folder, "package.json"));
  return ["proof-recipe", "@playwright/test"].filter((name) => {
    try {
      find(name);
      return false;
    } catch {
      return !existsSync(join(folder, "node_modules", name));
    }
  });
}

export async function init(typed: string[]): Promise<number> {
  const { names, flags } = readArgs(typed, initCommand);
  if (names.length > 1) throw new Mistake("One folder at a time: proof-recipe init e2e/proof");
  const cwd: string = process.cwd();
  const folder: string = resolve(names[0] ?? "proof");
  const shown = (path: string): string => relative(cwd, path) || ".";
  if (existsSync(folder) && !statSync(folder).isDirectory()) throw new Mistake(`${shown(folder)} is a file. Give the folder another name: proof-recipe init e2e/proof`);
  const config: string = join(folder, "proof.config.ts");
  if (existsSync(config)) throw new Mistake(`${shown(config)} is there already. Prove its flows with: npx proof-recipe prove`);

  const packagePath: string | undefined = packageAbove(cwd);
  if (packagePath === undefined) throw new Mistake("There is no package.json here or above. Make one first: npm init -y");
  const text: string = readFileSync(packagePath, "utf8");
  let pkg: Package;
  try {
    pkg = JSON.parse(text) as Package;
  } catch {
    throw new Mistake(`${shown(packagePath)} can't be read as JSON. Put that right first.`);
  }
  const url: string = flags.get("url")?.[0] ?? usualAddress(pkg);
  if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) throw new Mistake(`--url is an address such as http://localhost:3000, not "${url}".`);

  const home: string = dirname(packagePath);
  const inside: string = relative(home, folder).split(sep).join("/");
  // Found without being told, up to three folders down.
  const found: boolean = !inside.startsWith("..") && isFound(inside);
  const named: string = /^[\w./-]+$/.test(inside) ? inside : `"${inside}"`;
  const command: string = found ? "proof-recipe prove" : `proof-recipe prove --config ${named}`;
  const theirs: string | undefined = pkg.scripts?.prove;
  const flow: string = join(folder, "flows", "first.proof.ts");
  const ignore: string = join(folder, ".gitignore");
  const ignoreText: string | undefined = withLines(ignore, ignored);
  const changes: Change[] = [
    { path: config, what: `new: the app's address (${url}) and who signs in`, text: configText(url) },
    ...(existsSync(flow) ? [] : [{ path: flow, what: "new: a first flow, to replace with yours", text: flowText }]),
    ...(ignoreText === undefined ? [] : [{ path: ignore, what: `${existsSync(ignore) ? "more lines" : "new"}: what runs make stays out of git`, text: ignoreText }]),
    ...(theirs === undefined ? [{ path: packagePath, what: `one more script: "prove": "${command}"`, text: withScript(text, "prove", command) }] : []),
  ];

  const wide: number = Math.max(...changes.map((each) => shown(each.path).length));
  process.stdout.write(`${flags.has("dry-run") ? "This would change" : "This changes"}:\n${changes.map((each) => `  ${shown(each.path).padEnd(wide)}  ${each.what}`).join("\n")}\nNothing else is touched.\n`);
  const isOther: boolean = theirs !== undefined && !/proof-recipe prove/.test(theirs);
  if (isOther) process.stdout.write(`${basename(packagePath)} has a prove script of its own, which stays as it is.\n`);
  if (flags.has("dry-run")) return exits.proved;
  if (!flags.has("yes") && process.stdin.isTTY && process.stdout.isTTY) {
    const asking = createInterface({ input: process.stdin, output: process.stdout });
    const answer: string = await asking.question("Go ahead? [Y/n] ");
    asking.close();
    if (/^n/i.test(answer.trim())) {
      process.stdout.write("Nothing was changed.\n");
      return exits.proved;
    }
  }
  for (const { path, text: written } of changes) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, written);
  }

  const manager = managerOf(home, pkg);
  const missing: string[] = missingFrom(home);
  const add: string = { npm: "npm install -D", pnpm: "pnpm add -D", yarn: "yarn add -D", bun: "bun add -d" }[manager];
  // npm builds it from the repository. The others take the copy that is built already.
  const source: string = `proof-recipe@github:rosneri/proof-recipe${manager === "npm" ? "" : "#release"}`;
  const sources: string[] = missing.map((each) => (each === "proof-recipe" ? source : each));
  // With another proof folder beside it, the command alone would not know which.
  const isOnly: boolean = found && isTheOne(config, home);
  const start: string = !isOther && isOnly ? { npm: "npm run prove", pnpm: "pnpm prove", yarn: "yarn prove", bun: "bun run prove" }[manager] : isOnly ? "npx proof-recipe prove" : `npx proof-recipe prove --config ${named}`;
  const steps: string[] = [
    ...(sources.length > 0 ? [`${add} ${sources.join(" ")}`] : []),
    "npx playwright install chromium   (once, for the browser)",
    `Start your app at ${url}, then: ${start}`,
    `Open the player it names, and write your own flow beside ${shown(flow)}`,
  ];
  process.stdout.write(`\nDone. Next:\n${steps.map((each, index) => `  ${index + 1}. ${each}`).join("\n")}\n`);
  return exits.proved;
}
