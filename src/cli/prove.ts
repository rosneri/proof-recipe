import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { calledAs } from "../again.js";
import { exits, Mistake, nearest } from "../mistake.js";
import { outcomeAt, outcomeFile, type Outcome } from "../outcome.js";
import { addressAsked, flagsGiven, type ProofReporterOptions } from "../reporter.js";
import { playerFolder } from "../update.js";
import { readArgs, type Command, type Given } from "./args.js";
import { configAt, configFrom, flowsOf, isCalled, nameOfFlow } from "./home.js";

export const proveCommand: Command = {
  name: "prove",
  usage: "[<flow>…] [options]",
  says: "Records flows and writes the player. Without a flow, it records them all.",
  flags: [
    { name: "against", takes: "<name>", says: "Prove a deployment: its address is in PROOF_<NAME>_URL", env: "PROOF_AGAINST" },
    { name: "base-url", takes: "<address>", says: "Prove the app at this address", env: "PROOF_BASE_URL" },
    { name: "grep", short: "g", takes: "<pattern>", says: "Only the proofs whose title matches" },
    { name: "project", takes: "<name>", many: true, says: "Only this project of the config; can be given again" },
    { name: "into", takes: "<player>", says: "Also put the new proofs into this player", env: "PROOF_INTO" },
    { name: "video", says: "Also export each proof as a video", env: "PROOF_VIDEO=1" },
    { name: "commit", takes: "<version>", says: "The app's version, when it can't be found out", env: "PROOF_COMMIT" },
    { name: "app", takes: "<folder>", says: "The app's folder, to read its version from", env: "PROOF_APP" },
    { name: "harmless", takes: "<name>", many: true, says: "A secret that was found and is harmless, by the name it was given; can be given again", env: "PROOF_HARMLESS" },
    { name: "trail", takes: "<module>", says: "The module that reads the server's rows", env: "PROOF_TRAIL" },
    { name: "out", takes: "<folder>", says: "Where the run's folder goes; out/ beside the config when left out", env: "PROOF_OUT" },
    { name: "config", short: "c", takes: "<file>", says: "The config, when there are several or it is somewhere else" },
  ],
  more: [
    "Playwright's own options work too: --headed, --debug, --ui, --list, --retries 2, --workers 4, --trace on…",
    "A flow is named by its file: checkout, checkout.proof.ts, flows/web/checkout, or checkout.proof.ts:12 for the proof at a line.",
  ],
  examples: ["proof-recipe prove checkout", "proof-recipe prove checkout --grep paypal --into path/to/player", "proof-recipe prove --base-url https://staging.example.com"],
};

/** What a script around the command knows better. */
export interface Around {
  /** The app starts with the flow, so it doesn't answer before. */
  startsItself?: boolean;
  /** How to call the command again. */
  called?: string;
}

/** How the person called this, so that what is shown to them can be typed as it is. */
export function calledBy(command: string): string {
  if (process.env.npm_lifecycle_event !== command) return `npx proof-recipe ${command}`;
  const [, manager = "npm"] = /^(pnpm|yarn|bun)\//.exec(process.env.npm_config_user_agent ?? "") ?? [];
  return { npm: `npm run ${command} --`, pnpm: `pnpm run ${command}`, yarn: `yarn ${command}`, bun: `bun run ${command}` }[manager]!;
}

function unknown(asked: string, names: string[]): string {
  const name: string = asked.split("/").at(-1)!.replace(/\.proof\.\w+$/, "").toLowerCase();
  const near: string | undefined = names.find((each) => name.length > 2 && each.toLowerCase().includes(name)) ?? nearest(name, names);
  return `No flow is called "${asked}".${near === undefined ? "" : ` Did you mean ${near}?`}${names.length > 0 ? `\nThere are: ${names.join(", ")}` : " There are no flows yet: a flow is a file that ends in .proof.ts."}`;
}

/** Exactly this file, as Playwright takes it: a pattern, and maybe a line. */
function patternOf(file: string, line: string): string {
  return `${file.replaceAll("\\", "/").split("/").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\\\/]")}${line === "" ? "$" : line}`;
}

interface Chosen {
  /** The files, relative to the config. */
  files: { file: string; line: string }[];
  /** Names two flows share. */
  shared: boolean;
}

function chosen(asked: string[], all: string[], projects: string[]): Chosen {
  const names: string[] = all.map((file) => nameOfFlow(file, all));
  const files = asked.flatMap((each) => {
    const [, name = each, line = ""] = /^(.*?)((?::\d+){0,2})$/.exec(each) ?? [];
    const found: string[] = all.filter((file) => isCalled(file, name));
    if (found.length === 0) throw new Mistake(unknown(each, names));
    if (found.length > 1 && projects.length === 0) throw new Mistake(`${found.length} flows are called "${each}": ${found.map((file) => nameOfFlow(file, all)).join(", ")}. Say which.`);
    return found.map((file) => ({ file, line }));
  });
  return { files, shared: names.some((name) => name.includes("/")) };
}

/**
 * The project that is meant when none is named: the one called like the flows' own folder, or `web`.
 * A config with neither runs every project the flows are in.
 */
function projectFor(files: string[], text: string): string | undefined {
  const isNamed = (name: string): boolean => new RegExp(`name:\\s*["'\`]${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`]`).test(text);
  const folders = new Set(files.map((file) => basename(dirname(file))));
  const [only] = [...folders];
  if (folders.size === 1 && only && isNamed(only)) return only;
  return (files.length === 0 || folders.size > 1) && isNamed("web") ? "web" : undefined;
}

interface Place {
  /** The address, when it was asked for. */
  asked?: string;
  /** The one the config falls back to. */
  usual?: string;
}

function placeOf(against: string | undefined, typed: string | undefined, text: string): Place {
  const checked = (address: string, from: string): string => {
    if (!URL.canParse(address) || !/^https?:$/.test(new URL(address).protocol)) throw new Mistake(`${from} is an address such as http://localhost:3000, not "${address}".`);
    return address;
  };
  if (typed !== undefined) return { asked: checked(typed, "--base-url") };
  if (against !== undefined) {
    const name = `PROOF_${against.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_URL`;
    const address: string | undefined = process.env[name] || (against === "local" ? undefined : "");
    if (address === "") throw new Mistake(`There is no address for "${against}": set ${name}, or pass --base-url.`);
    if (address !== undefined) return { asked: checked(address, name) };
  }
  if (process.env.PROOF_BASE_URL) return { asked: checked(process.env.PROOF_BASE_URL, "PROOF_BASE_URL") };
  const [, usual] = /PROOF_BASE_URL\s*(?:\?\?|\|\|)\s*["'`](https?:\/\/[^"'`$]+)["'`]/.exec(text) ?? [];
  return usual === undefined ? {} : { usual };
}

/** Why the app can't be proved now, or nothing when it answers. */
async function silence(address: string): Promise<string | undefined> {
  const plain = new URL(address);
  const { username, password } = plain;
  plain.username = plain.password = "";
  // A name and password in the address are sent the way a browser does.
  const headers: Record<string, string> = username === "" ? {} : { authorization: `Basic ${Buffer.from(`${decodeURIComponent(username)}:${decodeURIComponent(password)}`).toString("base64")}` };
  const at: string = plain.href.replace(/\/$/, "");
  try {
    const { status } = await fetch(plain, { redirect: "manual", headers, signal: AbortSignal.timeout(10_000) });
    return status < 500 ? undefined : `${at} answers with an error (${status}). Nothing was recorded.`;
  } catch (error) {
    if ((error as Error).name === "TimeoutError") return `${at} takes the connection and never answers. Nothing was recorded.`;
    const code = String((error as { cause?: { code?: string } }).cause?.code ?? "");
    // The browser may be told to take a certificate that this can't check.
    return /CERT|SSL|TLS|SELF_SIGNED/.test(code) ? undefined : `${at} does not answer. Start the app, then run again.`;
  }
}

/** Playwright's own command, as the proofs use it. */
function playwrightFor(config: string): string {
  for (const from of [config, fileURLToPath(import.meta.url)]) {
    const { resolve: find } = createRequire(from);
    try {
      const { version } = JSON.parse(readFileSync(find("@playwright/test/package.json"), "utf8")) as { version: string };
      const [major = 0, minor = 0] = version.split(".").map(Number);
      if (major < 1 || (major === 1 && minor < 59)) throw new Mistake(`This needs @playwright/test 1.59 or newer, and ${version} is installed. Run: npm install -D @playwright/test@latest`);
      return find("@playwright/test/cli");
    } catch (error) {
      if (error instanceof Mistake) throw error;
    }
  }
  throw new Mistake("@playwright/test is not installed. Run: npm install -D @playwright/test && npx playwright install chromium");
}

/** The config's own reporters give way to the ones that were asked for, except the one that makes the player. */
function withOurs(passed: string[]): string[] {
  const beside: string = fileURLToPath(new URL(`../reporter-beside${extname(fileURLToPath(import.meta.url))}`, import.meta.url));
  return passed.map((each) => (each.startsWith("--reporter=") ? `${each},${beside}` : each));
}

/** The words after the command that record the same again, without the flows and --grep. */
function againOf({ flags }: Given, project: string | undefined): string[] {
  const kept = ["config", "against", "base-url"].flatMap((name) => (flags.get(name) ?? []).flatMap((value) => [`--${name}`, value]));
  return project === undefined ? kept : ["--project", project, ...kept];
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<number> {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { stdio: "inherit", env });
    // Ctrl+C reaches the child by itself. It ends the run in good order, and this waits for it.
    const wait = (): void => undefined;
    const pass = (signal: NodeJS.Signals): boolean => child.kill(signal);
    process.on("SIGINT", wait).on("SIGTERM", pass);
    child.once("error", fail);
    child.once("exit", (code, signal) => {
      process.off("SIGINT", wait).off("SIGTERM", pass);
      done(code ?? (signal === "SIGINT" ? 130 : 143));
    });
  });
}

const results = "test-results";
const lastRun = ".last-run.json";

/** What failed last, where `--last-failed` looks for it. */
function lend(home: string, attempt: string): void {
  const last: string = join(home, results, lastRun);
  if (!existsSync(last)) return;
  mkdirSync(join(home, results, attempt), { recursive: true });
  copyFileSync(last, join(home, results, attempt, lastRun));
}

/** Leaves nothing of this run's own folder but what Playwright saved about a failure. */
function leave(home: string, attempt: string): void {
  const folder: string = join(home, results, attempt);
  if (existsSync(join(folder, lastRun))) renameSync(join(folder, lastRun), join(home, results, lastRun));
  if (existsSync(folder) && readdirSync(folder).length === 0) rmdirSync(folder);
}

function exitOf(status: number, outcome: Outcome | undefined): number {
  if (status >= 128) return status;
  if (outcome?.mistake) return exits.mistake;
  if (outcome?.noBrowser) return exits.noBrowser;
  if (outcome?.unsafe) return exits.unsafe;
  if (outcome?.failed) return exits.failed;
  // Playwright refused before a proof began: an unknown project, a config that doesn't load, no test found.
  return status === 0 ? exits.proved : exits.mistake;
}

export async function prove(typed: string[], around: Around = {}): Promise<number> {
  const given: Given = readArgs(typed, proveCommand, true);
  const { names, flags, passed } = given;
  const one = (name: string): string | undefined => flags.get(name)?.[0];

  const cwd: string = process.cwd();
  const configs: string | undefined = one("config");
  const config: string = configs === undefined ? configFrom(cwd) : configAt(configs, cwd);
  const home: string = dirname(config);
  /** Read, not run: what it says plainly is enough here, and Playwright runs it right after. */
  const text: string = readFileSync(config, "utf8");
  const all: string[] = flowsOf(config).map((file) => relative(home, file));
  const projects: string[] = flags.get("project") ?? [];
  const { files, shared } = chosen(names, all, projects);
  const usualProject: string | undefined = projects.length > 0 ? undefined : projectFor(files.length > 0 ? files.map(({ file }) => file) : all, text);
  const named: string[] = [...text.matchAll(/\bname:\s*["'`]([^"'`$]+)["'`]/g)].map(([, name]) => name!);
  for (const project of projects) {
    const near: string | undefined = named.includes(project) ? undefined : nearest(project, named);
    if (near !== undefined) throw new Mistake(`${basename(config)} has no project ${project}. Did you mean ${near}?`);
  }

  const against: string | undefined = one("against");
  const { asked, usual } = placeOf(against, one("base-url"), text);
  const into: string | undefined = one("into");
  if (into !== undefined) playerFolder(into);
  const app: string | undefined = one("app");
  if (app !== undefined && !existsSync(app)) throw new Mistake(`There is no folder at ${app}, which --app names as the app's.`);
  const trail: string | undefined = one("trail");
  if (trail !== undefined && !existsSync(trail)) throw new Mistake(`There is no trail module at ${trail}.`);
  const playwright: string = playwrightFor(config);

  const address: string | undefined = asked ?? usual;
  const starts: boolean = around.startsItself === true || /\bwebServer\b/.test(text);
  if (address !== undefined && !starts && !passed.includes("--list")) {
    const why: string | undefined = await silence(address);
    if (why !== undefined) throw new Mistake(why, exits.noApp);
  }

  const options: ProofReporterOptions = {
    ...(against !== undefined && { against }),
    ...(into !== undefined && { into: resolve(into) }),
    ...(flags.has("video") && { video: true }),
    ...(flags.has("commit") && { commit: one("commit")! }),
    ...(app !== undefined && { app: resolve(app) }),
    ...(flags.has("harmless") && { harmless: flags.get("harmless")! }),
    ...(trail !== undefined && { trail: resolve(trail) }),
    ...(flags.has("out") && { out: resolve(one("out")!) }),
  };
  const ownFolder: boolean = !passed.some((each) => each.startsWith("--output")) && !/\boutputDir\b/.test(text);
  const own: string = mkdtempSync(join(tmpdir(), "proof-"));
  const told: string = join(own, "outcome.json");
  const attempt: string = process.env.PROOF_RUN ?? String(process.pid);
  try {
    if (passed.includes("--last-failed")) lend(home, attempt);
    const status: number = await run(
      process.execPath,
      [
        playwright,
        "test",
        `--config=${config}`,
        ...(usualProject === undefined ? projects : [usualProject]).map((each) => `--project=${each}`),
        ...(flags.has("grep") ? [`--grep=${one("grep")!}`] : []),
        ...withOurs(passed),
        // Playwright empties this folder when a run starts, so two runs at once must not share it.
        ...(ownFolder ? [`--output=${join(home, results, attempt)}`] : []),
        ...files.map(({ file, line }) => patternOf(`${sep}${file}`, line)),
      ],
      {
        ...process.env,
        ...(asked !== undefined && { PROOF_BASE_URL: asked, [addressAsked]: asked }),
        [flagsGiven]: JSON.stringify(options),
        [outcomeFile]: told,
        [calledAs]: [around.called ?? calledBy("prove"), ...againOf(given, projects.length > 0 || shared ? "{project}" : usualProject === undefined ? "{project?}" : undefined)].join("\n"),
        PROOF_CONFIG: config,
        PROOF_RUN: attempt,
      },
    );
    return exitOf(status, outcomeAt(told));
  } finally {
    rmSync(own, { recursive: true, force: true });
    leave(home, attempt);
  }
}
