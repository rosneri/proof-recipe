import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { saidAbout } from "../about.js";
import { calledAs } from "../again.js";
import { isAlive } from "../alive.js";
import { addressName } from "../deployment.js";
import { didYouMean, exits, Mistake, nearest } from "../mistake.js";
import { listedFile, type Listed } from "../lister.js";
import { outcomeAt, outcomeFile, type Outcome } from "../outcome.js";
import { addressAsked, flagsGiven, type ProofReporterOptions } from "../reporter.js";
import { playerFolder } from "../update.js";
import { readArgs, type Command, type Given } from "./args.js";
import { called, configAt, configFrom, flowsOf, leftOut, nameOfFlow, type Flow, type Homes } from "./home.js";

export const proveCommand: Command = {
  name: "prove",
  usage: "[<flow>…] [options]",
  says: "Records flows and writes the player. Without a flow, it records them all.",
  flags: [
    { name: "against", takes: "<name>", says: "Prove a deployment: its address is in PROOF_<NAME>_URL", env: "PROOF_AGAINST" },
    { name: "base-url", takes: "<address>", says: "Prove the app at this address", env: "PROOF_BASE_URL" },
    { name: "grep", short: "g", takes: "<pattern>", says: "Only the proofs whose title matches" },
    { name: "project", takes: "<name>", many: true, says: "Only this project of the config; can be given again" },
    { name: "before", takes: "<run>", says: "Show each proof beside its recording in this earlier run or player, to see what changed; last takes the newest run", env: "PROOF_BEFORE" },
    { name: "into", takes: "<player>", says: "Also put the new proofs into this player", env: "PROOF_INTO" },
    { name: "title", takes: "<text>", says: "What the run is about, shown first in the player", env: "PROOF_TITLE" },
    { name: "link", takes: "<address>", says: "The change or ticket it belongs to", env: "PROOF_LINK" },
    { name: "theme", takes: "<file>", says: "A CSS file with your own colours and fonts, for the player and its videos", env: "PROOF_THEME" },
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
  /** The project to record with, for flows that are in several. */
  usual?: string;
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
function patternOf({ file, line }: Chosen): string {
  return `${file.replaceAll("\\", "/").split("/").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\\\/]")}${line === "" ? "$" : line}`;
}

/** A title as the tool writes it has a "›" between the claim and the variation. Playwright has a space there. */
function titled(pattern: string): string {
  return pattern.replaceAll(" › ", "(?: › | )");
}

interface Chosen extends Flow {
  /** ":12", or nothing. */
  line: string;
}

/** The flows that were named, or all. */
function chosen(asked: string[], all: Flow[], homes: Homes, projects: string[]): Chosen[] {
  const within = (each: Flow): boolean => projects.length === 0 || projects.some((project) => project.includes("*") || each.projects.some((name) => name.toLowerCase() === project.toLowerCase()));
  const files: string[] = all.map(({ file }) => file);
  const nameOf = (file: string): string => nameOfFlow(file, files);
  return asked.flatMap((each) => {
    const [, name = each, line = ""] = /^(.*?)((?::\d+){0,2})$/.exec(each) ?? [];
    const found: string[] = called(name, files, homes);
    if (found.length === 0) throw new Mistake(unknown(name, files.map(nameOf)));
    const flows: Flow[] = all.filter((one) => found.includes(one.file) && within(one));
    if (flows.length === 0) throw new Mistake(`${name} is not a flow of ${projects.join(" or ")}, but of ${[...new Set(all.filter(({ file }) => found.includes(file)).flatMap((one) => one.projects))].join(" and ")}.`);
    if (flows.length > 1) throw new Mistake(`${flows.length} flows are called "${name}": ${flows.map(({ file }) => nameOf(file)).join(", ")}. Say which.`);
    return flows.map((one) => ({ ...one, line }));
  });
}

/** The address that was asked for, or nothing: then the config's own is used. */
function addressOf(against: string | undefined, typed: string | undefined, isNamed: boolean): string | undefined {
  const checked = (address: string, from: string): string => {
    if (!URL.canParse(address) || !/^https?:$/.test(new URL(address).protocol)) throw new Mistake(`${from} is an address such as http://localhost:3000, not "${address}".`);
    return address;
  };
  if (typed !== undefined) return checked(typed, "--base-url");
  const plain: string | undefined = process.env.PROOF_BASE_URL || undefined;
  if (against !== undefined) {
    const name: string = addressName(against);
    const address: string | undefined = process.env[name] || undefined;
    if (address !== undefined) return checked(address, name);
    // As a variable it may only name the place that PROOF_BASE_URL is the address of.
    if (against !== "local" && (isNamed || plain === undefined)) throw new Mistake(`There is no address for "${against}": set ${name}, or pass --base-url.`);
  }
  return plain === undefined ? undefined : checked(plain, "PROOF_BASE_URL");
}

/** How long the app's first answer is waited for. */
const patience = 10_000;

/** What is wrong with the app's answer, and whether there is no use in going on. */
async function silence(address: string): Promise<{ says: string; ends?: true } | undefined> {
  const plain = new URL(address);
  const { username, password } = plain;
  plain.username = plain.password = "";
  // A name and password in the address are sent the way a browser does.
  const headers: Record<string, string> = username === "" ? {} : { authorization: `Basic ${Buffer.from(`${decodeURIComponent(username)}:${decodeURIComponent(password)}`).toString("base64")}` };
  const at: string = plain.href.replace(/\/$/, "");
  try {
    const { status } = await fetch(plain, { redirect: "manual", headers, signal: AbortSignal.timeout(patience) });
    return status < 500 ? undefined : { says: `${at} answers with an error (${status}).` };
  } catch (error) {
    if ((error as Error).name === "TimeoutError") return { says: `${at} has not answered for ${patience / 1000} seconds.` };
    const code = String((error as { cause?: { code?: string } }).cause?.code ?? "");
    const isUnknown: boolean = code === "ENOTFOUND" && !Object.keys(process.env).some((name) => /^(https?|all)_proxy$/i.test(name));
    // Anything else, such as a certificate that this can't check, may be no trouble to the browser.
    return code === "ECONNREFUSED" || isUnknown ? { says: `${at} does not answer.`, ends: true } : undefined;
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

/** A module of this package that Playwright loads by its path. */
function ours(name: string): string {
  const path: string = fileURLToPath(new URL(`../${name}${extname(fileURLToPath(import.meta.url))}`, import.meta.url));
  // Playwright takes a comma for the start of another reporter, and a path as one from here.
  return path.includes(",") ? relative(process.cwd(), path) : path;
}

/** The config's own reporters give way to the ones that were asked for, except the one that makes the player. */
function withOurs(passed: string[]): string[] {
  return passed.map((each) => (each.startsWith("--reporter=") ? `${each},${ours("reporter-beside")}` : each));
}

/** What the config says, as Playwright reads it. Nothing of a flow runs. */
async function listedBy(playwright: string, config: string, env: NodeJS.ProcessEnv, into: string): Promise<Listed> {
  const none = "a name that no flow has";
  const child = spawn(process.execPath, [playwright, "test", `--config=${config}`, "--list", `--reporter=${ours("lister")}`, none], { env: { ...env, [listedFile]: into }, stdio: ["ignore", "pipe", "pipe"] });
  let said = "";
  child.stdout.on("data", (each: Buffer) => (said += each.toString()));
  child.stderr.on("data", (each: Buffer) => (said += each.toString()));
  await new Promise((done, fail) => child.once("error", fail).once("close", done));
  if (!existsSync(into)) throw new Mistake(`${basename(config)} does not load.\n${said.trim()}`);
  return JSON.parse(readFileSync(into, "utf8")) as Listed;
}

/** The words after the command that record the same again, without the flows and --grep. */
function againOf({ flags }: Given): string[] {
  return ["config", "against", "base-url"].flatMap((name) => (flags.get(name)?.slice(-1) ?? []).flatMap((value) => [`--${name}`, value]));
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

/** How many failing runs Playwright's own files are kept of. */
const mostKept = 5;

/** Leaves nothing of this run's own folder but what Playwright saved about a failure, and that of the last few runs. */
function leave(home: string, attempt: string): void {
  const folder: string = join(home, results, attempt);
  if (existsSync(join(folder, lastRun))) renameSync(join(folder, lastRun), join(home, results, lastRun));
  if (existsSync(folder) && readdirSync(folder).length === 0) rmdirSync(folder);
  const all: string = join(home, results);
  if (!existsSync(all)) return;
  // They are called by the number of the command's process. One that still runs needs its own.
  const over: string[] = readdirSync(all).filter((name) => /^\d+$/.test(name) && (name === attempt || !isAlive(Number(name))));
  const runs = over.map((name) => ({ path: join(all, name), at: statSync(join(all, name), { throwIfNoEntry: false })?.mtimeMs ?? 0 })).sort((a, b) => b.at - a.at);
  for (const { path } of runs.slice(mostKept)) rmSync(path, { recursive: true, force: true });
}

/** How the command ends, and what there is to say about a run that made no player. */
function exitOf(status: number, outcome: Outcome | undefined, { listed, config, asked }: { listed: boolean; config: string; asked: string }): number {
  if (status >= 128) return status;
  if (outcome?.mistake) return exits.mistake;
  if (outcome?.noBrowser) return exits.noBrowser;
  if (outcome?.unsafe) return exits.unsafe;
  if (outcome?.failed) return exits.failed;
  if (listed) return status === 0 ? exits.proved : exits.mistake;
  if (outcome?.player) return status === 0 ? exits.proved : exits.failed;
  if (outcome === undefined && status === 0) {
    throw new Mistake(`The tests ran, and no player was made: ${basename(config)} does not have the reporter that makes it. Add it: reporter: [["list"], ["proof-recipe/reporter"]]`);
  }
  if (outcome?.emptyShard && status === 0) {
    process.stdout.write("There are more shards than flows, so this one had nothing to run.\n");
    return exits.proved;
  }
  if (status === 0) throw new Mistake("The tests ran, and none of them recorded a proof. A proof is a test that uses proof.step and proof.check, with the test from proof-recipe.", exits.failed);
  // Playwright refused before a proof began, and has said why, or found no test.
  if (outcome !== undefined && !outcome.broken && asked !== "") throw new Mistake(`No proof was found for ${asked}.`);
  return exits.mistake;
}

export async function prove(typed: string[], around: Around = {}): Promise<number> {
  const given: Given = readArgs(typed, proveCommand, true);
  const { names, flags, passed } = given;
  const one = (name: string): string | undefined => flags.get(name)?.at(-1);

  const cwd: string = process.cwd();
  const named: string | undefined = one("config");
  const config: string = named === undefined ? configFrom(cwd, names) : configAt(named, cwd);
  const home: string = dirname(config);
  const projects: string[] = flags.get("project") ?? [];

  const against: string | undefined = one("against") ?? (process.env.PROOF_AGAINST || undefined);
  const asked: string | undefined = addressOf(against, one("base-url"), flags.has("against"));
  const into: string | undefined = one("into");
  if (into !== undefined) playerFolder(into);
  const before: string | undefined = one("before");
  const app: string | undefined = one("app");
  if (app !== undefined && !existsSync(app)) throw new Mistake(`There is no folder at ${app}, which --app names as the app's.`);
  const trail: string | undefined = one("trail");
  if (trail !== undefined && !existsSync(trail)) throw new Mistake(`There is no trail module at ${trail}.`);
  const playwright: string = playwrightFor(config);

  const options: ProofReporterOptions = {
    ...(against !== undefined && { against }),
    ...saidAbout({ title: one("title"), link: one("link") }),
    ...(into !== undefined && { into: resolve(into) }),
    ...(before !== undefined && { before: before === "last" ? before : resolve(before) }),
    ...(flags.has("video") && { video: true }),
    ...(flags.has("theme") && { theme: resolve(one("theme")!) }),
    ...(flags.has("commit") && { commit: one("commit")! }),
    ...(app !== undefined && { app: resolve(app) }),
    ...(flags.has("harmless") && { harmless: flags.get("harmless")! }),
    ...(trail !== undefined && { trail: resolve(trail) }),
    ...(flags.has("out") && { out: resolve(one("out")!) }),
  };
  const own: string = mkdtempSync(join(tmpdir(), "proof-"));
  const told: string = join(own, "outcome.json");
  const attempt: string = process.env.PROOF_RUN ?? String(process.pid);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    // Set to nothing, as a build does with one it doesn't have, is not set.
    ...(process.env.PROOF_BASE_URL === "" && { PROOF_BASE_URL: undefined }),
    ...(asked !== undefined && { PROOF_BASE_URL: asked, [addressAsked]: asked }),
    PROOF_CONFIG: config,
    PROOF_RUN: attempt,
  };
  try {
    const listed: Listed = await listedBy(playwright, config, env, join(own, "listed.json"));
    const all: Flow[] = flowsOf(listed);
    const lost: number = all.length > 0 ? 0 : leftOut(listed).length;
    if (lost > 0) throw new Mistake(`${basename(config)} leaves out ${lost === 1 ? "the one flow" : `all ${lost} flows`} in its folder. Say which files are flows: testMatch: /.*\\.proof\\.ts/`);
    for (const project of projects) {
      const known: string[] = listed.projects.map(({ name }) => name);
      if (project.includes("*") || known.some((name) => name.toLowerCase() === project.toLowerCase())) continue;
      const some: string[] = known.filter((name) => name !== "");
      throw new Mistake(`${basename(config)} has no project ${project}.${didYouMean(project, some)} ${some.length === 0 ? "It names none, so leave --project out." : `It has: ${some.join(", ")}.`}`);
    }
    const files: Chosen[] = chosen(names, all, { cwd, home, folders: listed.projects.map(({ folder }) => folder) }, projects);
    const { usual } = around;
    const within: string[] = projects.length > 0 || usual === undefined || !(files.length > 0 ? files : all.filter((each) => each.projects.includes(usual))).every((each) => each.projects.includes(usual)) ? projects : [usual];

    const isListing: boolean = passed.includes("--list");
    if (around.startsItself !== true && !listed.startsApp && !isListing) {
      const inUse = listed.projects.filter(({ name }) => (within.length > 0 ? within.includes(name) : (files.length > 0 ? files : all).some((each) => each.projects.includes(name))));
      const addresses = new Set(asked !== undefined ? (inUse.some(({ byProxy }) => byProxy) ? [] : [asked]) : inUse.flatMap(({ address, byProxy }) => (address !== undefined && !byProxy && /^https?:/.test(address) && URL.canParse(address) ? [address] : [])));
      const troubles = (await Promise.all([...addresses].map(silence))).filter((each) => each !== undefined);
      const end = listed.setsUp ? undefined : troubles.find(({ ends }) => ends);
      if (end) throw new Mistake(`${end.says} Start the app, then run again.`, exits.noApp);
      for (const { says } of troubles) process.stderr.write(`! ${says} The flows run anyway.\n`);
    }

    const ownFolder: boolean = !passed.some((each) => each.startsWith("--output")) && !/\boutputDir\b/.test(readFileSync(config, "utf8"));
    if (passed.includes("--last-failed")) lend(home, attempt);
    const status: number = await run(
      process.execPath,
      [
        playwright,
        "test",
        `--config=${config}`,
        ...within.map((each) => `--project=${each}`),
        ...(flags.has("grep") ? [`--grep=${titled(one("grep")!)}`] : []),
        ...withOurs(passed),
        // Playwright empties this folder when a run starts, so two runs at once must not share it.
        ...(ownFolder ? [`--output=${join(home, results, attempt)}`] : []),
        ...files.map(patternOf),
      ],
      { ...env, [flagsGiven]: JSON.stringify(options), [outcomeFile]: told, [calledAs]: [around.called ?? calledBy("prove"), ...againOf(given)].join("\n") },
    );
    const what: string = [...names, ...(flags.has("grep") ? [`--grep ${one("grep")!}`] : [])].join(" ");
    return exitOf(status, outcomeAt(told), { listed: isListing || passed.some((each) => each === "--ui" || each === "--debug"), config, asked: what });
  } finally {
    rmSync(own, { recursive: true, force: true });
    leave(home, attempt);
  }
}
