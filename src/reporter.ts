import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestError,
  TestResult,
  TestStep,
} from "@playwright/test/reporter";
import { existsSync, mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { aboutRun, flowName, provenFlow, runFolderName } from "./folder.js";
import { gathered, safeName, type Gathered } from "./gather.js";
import { clockOffset, placed } from "./place.js";
import { describeUpdate, playerFolder, playerPage, runIn, updateProofs, type Update } from "./update.js";
import { goingEvery, goingFile, runsIn, type KeptRun } from "./runs.js";
import { exportRun } from "./export.js";
import { addressRule } from "./address.js";
import { openBrowser } from "./browser.js";
import { contentsText, isUnsafe } from "./contents.js";
import { everyText, Hidden } from "./hidden.js";
import { madeWith } from "./made.js";
import { filmsOf, inlined, filesBeside, inlinedPages, mostInlined, picturesOf, sizeOf, writeWhole } from "./media.js";
import { inlinedPictures } from "./pictures.js";
import { newKey, sealingKey, type Known } from "./sealed.js";
import { lookedThrough, searched } from "./search.js";
import { commandOf } from "./again.js";
import { pageOf, playerDataOf, playerOf } from "./player.js";
import { hasTrail } from "./narrator.js";
import { partsFolder } from "./parts.js";
import { Mistake, exits } from "./mistake.js";
import { tell } from "./outcome.js";
import { checkHolds } from "./hold.js";
import { checkOptions, checkSettings, isOn, misspelt } from "./settings.js";
import { saidAbout } from "./about.js";
import { addressName } from "./deployment.js";
import { counted, headlineOf, runFails, saidOf } from "./result.js";
import { withForks } from "./scenarios.js";
import { summaryOf } from "./summary.js";
import { claimOf, isProof, knownFor, reasonOf, variationOf, specFileOf, type Around } from "./tests.js";
import type { Browser, LaunchOptions } from "@playwright/test";
import { runFormat, type Carries, type ProofRecord, type ProofRun, type ProvenFlow, type ReadTrail, type RunStamp } from "./types.js";
import { themeOf } from "./theme.js";
import { notKnown, topOf, versionOf, type AppFound, type Version } from "./version.js";

export interface ProofReporterOptions {
  /** What the run is about, shown first: "Checkout with PayPal". Default: PROOF_TITLE. */
  title?: string;
  /** The web address of the change or ticket it belongs to. Default: PROOF_LINK. */
  link?: string;
  /** Where run folders go. Default: `out` beside the config. */
  out?: string;
  /** A `ReadTrail`, or the path of a module exporting `readTrail`. Leave out for no server lane. */
  trail?: string | ReadTrail;
  /** The label of where it ran (local, staging…). Default: PROOF_AGAINST, or the app's host, or "local" for this machine. */
  against?: string;
  /** Put the recordings and HTML captures inside index.html so the file alone plays. Default: true. */
  inline?: boolean;
  /** Also export each flow as a video with its steps, checks and server lane drawn on (videos/). Default: PROOF_VIDEO=1. */
  video?: boolean;
  /** The version of the app under test, when you know it: a commit, a tag. Default: PROOF_COMMIT. */
  commit?: string;
  /** The app's own folder on this machine, to read its commit from. Default: PROOF_APP. */
  app?: string;
  /**
   * Secrets found in the player that are harmless, by the name the search gives them, such as
   * `cookie "sid"`. The player says that you said so. Default: PROOF_HARMLESS, one per line.
   */
  harmless?: string[];
  /** An existing player (its folder or index.html) to put this run's proofs into. Default: PROOF_INTO. */
  into?: string;
  /** A CSS file with your own colours and fonts, for the player and its videos. Default: PROOF_THEME. */
  theme?: string;
  /** An earlier run or player: each proof stands beside its recording there. "last" is the newest run in `out`. Default: PROOF_BEFORE. */
  before?: string;
}

const known: (keyof ProofReporterOptions)[] = ["title", "link", "out", "trail", "against", "inline", "video", "commit", "app", "harmless", "into", "before", "theme"];

/** Set by the command: what was typed after it, as options. It wins over what the config says. */
export const flagsGiven = "PROOF_FLAGS";
/** Set by the command: the address that was asked for. */
export const addressAsked = "PROOF_ASKED";

interface Told {
  flow: ProvenFlow;
  record: ProofRecord;
}

/** One try of a test, with its files already in the run folder. */
interface Try extends Gathered {
  result: TestResult;
  /** Why its record could not be used. */
  broken?: string;
}

const nothing: ProofRecord = { shown: "none", events: [], actors: [], traces: [] };

const margin = 5_000;
const longest = 60 * 60 * 1000;

interface Trail {
  read: ReadTrail;
  standIn: boolean;
}

async function trailOf(path: string | ReadTrail | undefined): Promise<Trail | undefined> {
  if (typeof path === "function") return { read: path, standIn: false };
  if (!path) return undefined;
  const loaded = (await import(pathToFileURL(path).href)) as { readTrail?: ReadTrail; standIn?: boolean };
  if (typeof loaded.readTrail !== "function") throw new Error(`${path} does not export readTrail.`);
  return { read: loaded.readTrail, standIn: loaded.standIn === true };
}

function isSameAddress(a: string, b: string): boolean {
  return URL.canParse(a) && URL.canParse(b) ? new URL(a).href === new URL(b).href : a === b;
}

/** What to call the place at an address: this machine is "local", another is its host. */
function nameOfPlace(address: string | undefined): string {
  if (address === undefined || !URL.canParse(address)) return "local";
  const { hostname, host } = new URL(address);
  return /^(localhost|.*\.localhost|127\..*|0\.0\.0\.0|\[::1\]|)$/.test(hostname) ? "local" : host;
}

/** An error in one line. */
function lineOf(error: unknown): string {
  return String(error instanceof Error ? error.message : error).split("\n")[0] ?? "";
}

function describedBy(test: TestCase): { description?: string } {
  const description: string | undefined = test.annotations.find((each) => each.type === "description")?.description;
  return description === undefined ? {} : { description };
}

function expectedOf(test: TestCase): "passed" | "failed" | "skipped" {
  return test.expectedStatus === "failed" || test.expectedStatus === "skipped" ? test.expectedStatus : "passed";
}

/** What to say when nothing could be recorded because there is no browser: that is nobody's failed proof. */
function missingBrowser(told: Told[]): string | undefined {
  const recorded: Told[] = told.filter(({ flow }) => flow.verdict !== "skipped" && flow.verdict !== "unrun");
  const errors: string[] = recorded.map(({ flow }) => `${flow.error ?? ""}\n${flow.errorFull ?? ""}`);
  if (errors.length === 0) return undefined;
  if (errors.every((each) => /Executable doesn't exist|executable doesn't exist/.test(each))) {
    const [, at] = /executable doesn't exist at (\S+)/i.exec(errors[0]!) ?? [];
    return process.env.PROOF_CHROMIUM && at === process.env.PROOF_CHROMIUM
      ? `There is no browser at ${at}, which PROOF_CHROMIUM names. Nothing was recorded.`
      : "There is no browser to record with, so nothing was recorded. Install it with: npx playwright install chromium";
  }
  if (errors.every((each) => /Host system is missing dependencies/.test(each))) {
    return "The browser can't start, because this machine lacks libraries it needs, so nothing was recorded. Install them with: npx playwright install --with-deps chromium";
  }
  return undefined;
}

/** What the terminal says: the count, then a line for each proof that is not proved. */
function endingOf(run: ProofRun): string {
  const flows: ProvenFlow[] = counted(run.flows);
  return [
    `${headlineOf(run.flows)}.`,
    ...flows
      .filter((flow) => flow.verdict !== "proved" || (flow.tries ?? 1) > 1)
      .map((flow) => {
        const { sign, label } = saidOf(flow);
        return `  ${sign} ${flow.title} (${flow.project}): ${label}.${flow.error ? ` ${flow.error}` : ""}`;
      }),
    ...(run.otherFailures ? [`${run.otherFailures} other ${run.otherFailures === 1 ? "test" : "tests"} failed. ${run.otherFailures === 1 ? "It doesn't" : "They don't"} use proof, so ${run.otherFailures === 1 ? "it isn't" : "they aren't"} in the player.`] : []),
  ].join("\n");
}

export default class ProofReporter implements Reporter {
  private readonly startedAt = new Date();
  private isShard = false;
  private readonly tries = new Map<TestCase, Try[]>();
  private gatheredSoFar = 0;
  private suite: Suite | undefined;
  private maxFailures = 0;
  private configFile: string | undefined;
  private projects: FullConfig["projects"] = [];
  /** What is wrong with its options. Thrown from the constructor it would come with Playwright's own lines around it. */
  private readonly wrong: unknown;
  private readonly options: ProofReporterOptions = {};
  private against = "local";
  private subject: { title?: string; link?: string } = {};
  private root = "";
  private trail: string | ReadTrail | undefined;
  private trailRead: Promise<Trail | undefined> = Promise.resolve(undefined);
  private readonly inline: boolean = true;
  private readonly video: boolean = false;
  private into: string | undefined;
  private before: string | undefined;
  private readonly commit: string | undefined;
  private app: string | undefined;
  private theme?: string;
  /** Each address this run proved against, and which version it found there. */
  private readonly versions = new Map<string, AppFound>();
  /** Says that the run is still going. */
  private going: NodeJS.Timeout | undefined;
  /** Undefined when Playwright only lists the tests. */
  private folder: string | undefined;
  private readonly harmless: string[] = [];
  /** Only this run's own processes have it. */
  private readonly key: string = newKey();
  private launch: LaunchOptions = {};
  private lookedAt = 0;
  private drafted = { at: 0, took: 0 };

  constructor(given: ProofReporterOptions = {}) {
    try {
      const typed = JSON.parse(process.env[flagsGiven] ?? "{}") as ProofReporterOptions;
      checkOptions(given, known);
      for (const name of ["inline", "video"] as const) if (given[name] !== undefined && typeof given[name] !== "boolean") throw new Mistake(`The reporter's ${name} is true or false, not ${JSON.stringify(given[name])}.`);
      const options: ProofReporterOptions = { ...given, ...typed };
      checkHolds();
      this.options = options;
      this.trail = options.trail ?? (process.env.PROOF_TRAIL || undefined);
      this.harmless = options.harmless ?? (process.env.PROOF_HARMLESS ?? "").split("\n").map((each) => each.trim()).filter((each) => each !== "");
      this.inline = options.inline ?? isOn("PROOF_INLINE", true);
      this.video = options.video ?? isOn("PROOF_VIDEO", false);
      this.commit = options.commit ?? (process.env.PROOF_COMMIT || undefined);
    } catch (error) {
      this.wrong = error;
    }
    // The workers inherit this. Tagging has no use without a lane to fill.
    process.env[hasTrail] = this.trail ? "1" : "0";
    process.env[sealingKey] = this.key;
  }

  onBegin(config: FullConfig, suite: Suite): void {
    this.suite = suite;
    this.maxFailures = config.maxFailures;
    this.isShard = config.shard !== null;
    this.configFile = config.configFile;
    this.projects = config.projects;
    const like = config.projects[0]?.use;
    this.launch = { ...like?.launchOptions, ...(like?.channel && { channel: like.channel }) };
    try {
      if (this.wrong !== undefined) throw this.wrong;
      this.settle(config, suite);
    } catch (error) {
      this.stop(error);
    }
    if (process.argv.includes("--list")) return;
    this.folder = this.claimed();
    // The workers write straight into this run's own folder.
    process.env[partsFolder] = this.parts;
    this.trailRead = trailOf(this.trail);
    this.trailRead.catch((error: unknown) => this.stop(new Mistake(`The trail module ${String(this.trail)} does not load: ${lineOf(error)}${/node_modules/.test(String(this.trail)) ? " Copy it beside your proof.config.ts, and name it there." : ""}`)));
  }

  /** Everything that can be wrong is said before anything is recorded, not after. */
  private settle(config: FullConfig, suite: Suite): void {
    const home: string = config.configFile ? dirname(config.configFile) : process.cwd();
    /** A path in the config is meant from the config. An older one may be from where the command runs. */
    const from = (path: string): string => [resolve(home, path), resolve(path)].find((each) => existsSync(each)) ?? resolve(home, path);
    const { options } = this;
    this.root = options.out !== undefined ? resolve(home, options.out) : process.env.PROOF_OUT ? resolve(process.env.PROOF_OUT) : join(home, "out");

    const chosen = suite.suites.flatMap((each) => each.project() ?? []);
    for (const { use } of chosen) checkSettings(use as Record<string, unknown>);
    for (const line of misspelt()) process.stderr.write(`${line}\n`);

    const asked: string | undefined = process.env[addressAsked];
    const others = chosen.map(({ use }) => use.baseURL ?? "").filter((each) => asked !== undefined && !isSameAddress(each, asked));
    if (asked !== undefined && chosen.length > 0 && others.length === chosen.length) {
      throw new Mistake(`${config.configFile ? basename(config.configFile) : "The config"} has the address ${others[0] || "of no app"}, not ${asked}. Let it read the one you give: baseURL: process.env.PROOF_BASE_URL || "http://localhost:3000"`);
    }
    this.subject = saidAbout({ title: options.title ?? process.env.PROOF_TITLE, link: options.link ?? process.env.PROOF_LINK });
    const place: string | undefined = options.against === undefined && process.env.PROOF_AGAINST ? process.env[addressName(process.env.PROOF_AGAINST)] : undefined;
    if (place && !chosen.some(({ use }) => isSameAddress(use.baseURL ?? "", place))) {
      throw new Mistake(`PROOF_AGAINST is ${process.env.PROOF_AGAINST!}, whose address is ${place}, and the config has ${chosen[0]?.use.baseURL ?? "no address"}. Run it with: npx proof-recipe prove`);
    }
    this.against = options.against ?? (process.env.PROOF_AGAINST || nameOfPlace(chosen[0]?.use.baseURL));

    if (typeof this.trail === "string") {
      const path: string = isAbsolute(this.trail) ? this.trail : options.trail === undefined ? resolve(this.trail) : from(this.trail);
      if (!existsSync(path)) throw new Mistake(`There is no trail module at ${this.trail}.`);
      this.trail = path;
    }
    const app: string | undefined = options.app !== undefined ? from(options.app) : process.env.PROOF_APP || undefined;
    if (app !== undefined && !existsSync(app)) throw new Mistake(`There is no folder at ${options.app ?? app}, which --app (or PROOF_APP) names as the app's.`);
    this.app = app;
    const theme: string | undefined = options.theme !== undefined ? from(options.theme) : process.env.PROOF_THEME || undefined;
    this.theme = theme === undefined ? undefined : themeOf(theme);
    const into: string | undefined = options.into !== undefined ? from(options.into) : process.env.PROOF_INTO || undefined;
    this.into = into === undefined ? undefined : playerFolder(into);
    const before: string | undefined = options.before === undefined || options.before === "last" ? options.before ?? (process.env.PROOF_BEFORE || undefined) : from(options.before);
    const earlier: KeptRun[] = before === "last" ? runsIn(this.root).filter(({ folder }) => existsSync(join(folder, "index.html"))) : [];
    const last: string | undefined = before === "last" ? (earlier.find(({ run }) => !run.unfinished) ?? earlier[0])?.folder : before;
    if (before === "last" && last === undefined) throw new Mistake(`There is no earlier run in ${this.root} to compare with. Record the version before first.`);
    this.before = last === undefined ? undefined : playerPage(last);
    if (this.before !== undefined) runIn(this.before);
  }

  /** Ends the run here, with one sentence. Playwright would only note that a reporter threw, and go on. */
  private stop(error: unknown): never {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    if (this.folder) rmSync(this.folder, { recursive: true, force: true });
    tell({ mistake: true });
    process.exit(exits.mistake);
  }

  /** A new folder. Names are to the minute, and another run may be asking for the same one now. */
  private claimed(): string {
    mkdirSync(this.root, { recursive: true });
    const about: string = aboutRun(this.subject.title, (this.suite?.allTests() ?? []).filter(({ type }) => type === "test").map((test) => flowName(specFileOf(test))));
    const name: string = runFolderName(this.startedAt, safeName(this.against), about && safeName(about));
    for (let n = 1; ; n += 1) {
      const folder: string = join(this.root, n === 1 ? name : `${name}-${n}`);
      try {
        mkdirSync(folder);
        const going: string = join(folder, goingFile);
        writeFileSync(going, String(process.pid));
        this.going = setInterval(() => existsSync(going) && utimesSync(going, new Date(), new Date()), goingEvery).unref();
        // One that is killed before its first proof has ended is still a run, to be listed and removed.
        const begun: ProofRun = { format: runFormat, ...this.subject, against: this.against, baseUrl: "", commit: notKnown, startedAt: this.startedAt.toISOString(), madeWith, unfinished: { done: 0, of: this.suite?.allTests().length ?? 0 }, flows: [] };
        writeFileSync(join(folder, "run.json"), JSON.stringify(begun, null, 2));
        return folder;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
  }

  /** Where something was recorded, in order. */
  private readonly addresses = new Set<string>();

  private get parts(): string {
    return join(this.folder ?? this.root, "parts");
  }

  /** Looked up until it is found, while the app is still running. */
  private versionAt(baseUrl: string): Version {
    let version: AppFound | undefined = this.versions.get(baseUrl);
    if (!version || version.commit === notKnown) {
      version = versionOf({ baseUrl, ...(this.commit !== undefined && { commit: this.commit }), ...(this.app !== undefined && { appFolder: this.app }), ...(this.configFile !== undefined && { proofs: dirname(this.configFile) }) });
      this.versions.set(baseUrl, version);
    }
    const { folder: _, ...known } = version;
    return known;
  }

  /** Where a test ran: what it recorded says so when it has an address of its own. */
  private baseUrlOf(test: TestCase, record: ProofRecord | undefined = this.tries.get(test)?.at(-1)?.record): string {
    return record?.address ?? String(test.parent.project()?.use.baseURL ?? "");
  }

  /** The app may run only while its test does, so the version is looked for from the first steps on. */
  onStepEnd(test: TestCase, _result: TestResult, step: TestStep): void {
    const baseUrl: string = this.baseUrlOf(test);
    const known: Version | undefined = this.versions.get(baseUrl);
    if (!this.folder || step.category !== "pw:api" || (known && known.commit !== notKnown) || Date.now() - this.lookedAt < 500) return;
    this.lookedAt = Date.now();
    this.versionAt(baseUrl);
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    if (!this.folder) return;
    const tries: Try[] = this.tries.get(test) ?? [];
    this.tries.set(test, tries);
    const project: string = safeName(test.parent.project()?.name || "default");
    this.gatheredSoFar += 1;
    const prefix = `${safeName(flowName(specFileOf(test)))}-${project}-${this.gatheredSoFar}`;
    try {
      const found: Gathered | undefined = gathered(this.folder, this.parts, test.id, result, prefix, this.key);
      if (found) this.addresses.add(this.baseUrlOf(test, found.record));
      if (found) this.versionAt(this.baseUrlOf(test, found.record));
      tries.push({ result, ...(found ?? { record: nothing, extraVideos: [] }) });
    } catch (error) {
      tries.push({ result, record: nothing, extraVideos: [], broken: `What it recorded could not be read: ${lineOf(error)}` });
    }
    this.draft();
  }

  /** The player as it stands, so a run that is killed leaves what it had. It never slows the run by more than a twentieth. */
  private draft(): void {
    const started: number = Date.now();
    if (!this.folder || started - this.drafted.at < this.drafted.took * 20) return;
    try {
      const { told } = this.told("passed", true);
      if (told.length === 0) return;
      const run: ProofRun = {
        // Searching takes until the end, so a run that is cut off has not been.
        ...this.clean(this.runOf(told.map(({ flow: { searched: _, ...flow } }) => flow))),
        unfinished: { done: this.tries.size, of: this.suite?.allTests().length ?? this.tries.size },
      };
      writeWhole(join(this.folder, "index.html"), playerOf(run));
      writeWhole(join(this.folder, "run.json"), JSON.stringify(run, null, 2));
    } catch (error) {
      process.stderr.write(`The unfinished player was not written: ${lineOf(error)}\n`);
    }
    this.drafted = { at: Date.now(), took: Date.now() - started };
  }

  /** Every value this run must not show, and every one that lets someone in. */
  private get known(): Known[] {
    return [...this.tries.values()].flatMap((tries) => tries.flatMap((each) => each.known ?? []));
  }

  /**
   * The run as it may be read. Each proof cleaned its own texts already. This also covers what was
   * learned later, by another proof, and what only the reporter hears: errors and server rows.
   */
  private clean(run: ProofRun): ProofRun {
    const hidden = new Hidden(this.known.filter((each) => each.kind === "hidden"));
    const { flows, link, ...rest } = run;
    const plain = addressRule();
    // Where a secret was found is told in the flow's own words, which may hold it.
    const none = new Hidden(this.known);
    const named = (carries: Carries): Carries => ({ ...carries, ...(carries.onScreen && { onScreen: carries.onScreen.map(({ name, where }) => ({ name, where: where.map((each) => none.text(each)) })) }) });
    return {
      ...everyText(rest, (text) => plain(hidden.text(text))),
      // Whoever ran it gave this address to be opened, so its parameters stay.
      ...(link !== undefined && { link: hidden.text(link) }),
      flows: flows.map(({ carries, ...flow }) => {
        const rule = carries?.safeParams ? addressRule(carries.safeParams) : plain;
        return { ...everyText(flow, (text) => rule(hidden.text(text))), ...(carries && { carries: named(carries) }) };
      }),
    };
  }

  /** Another app may have the port: said when what answered is not of the repo the proofs are in. */
  private get elsewhere(): string {
    const home: string | undefined = this.configFile && dirname(this.configFile);
    const mine: string | undefined = home && topOf(home);
    if (mine === undefined) return "";
    return [...this.versions]
      .flatMap(([address, { folder }]) => (folder === undefined || topOf(folder) === mine ? [] : [`! What answers at ${address} runs in ${folder}, which is another repo than these proofs. If that is not the app you meant, start yours at another port.\n`]))
      .join("");
  }

  /** Where the run was: the first address something was recorded at, or else the one it was meant for. */
  private get address(): string {
    return [...this.addresses, ...this.versions.keys()].find((each) => each !== "") ?? (this.suite?.allTests() ?? []).map((test) => this.baseUrlOf(test)).find((each) => each !== "") ?? "";
  }

  /** The run around these proofs. A proof against another address than the first one says so itself. */
  private runOf(flows: ProvenFlow[]): ProofRun {
    const baseUrl: string = this.address;
    return {
      format: runFormat,
      ...this.subject,
      against: this.against,
      baseUrl,
      ...this.versionAt(baseUrl),
      startedAt: this.startedAt.toISOString(),
      madeWith,
      flows: withForks(flows),
    };
  }

  /** Every proof the run chose, in order, each followed by its earlier tries. */
  private told(ended: string, soFar = false): { told: Told[]; otherFailures: number } {
    const all: TestCase[] = this.suite?.allTests() ?? [...this.tries.keys()];
    const around: Around = { all, ended, maxFailures: this.maxFailures };
    const recorded = new Set(all.filter((test) => this.tries.get(test)?.some((each) => each.record !== nothing || each.broken)));
    const proofs: TestCase[] = all.filter((test) => isProof(test, all, recorded));
    const told: Told[] = [];
    let otherFailures = 0;
    for (const test of all) {
      if (!proofs.includes(test)) {
        if (test.outcome() === "unexpected" && test.results.some((result) => result.status !== "skipped")) otherFailures += 1;
        continue;
      }
      // In a serial group, one that passed is run once more when another is tried again.
      const tries: Try[] = (this.tries.get(test) ?? []).filter((each, index, all) => index === all.length - 1 || (each.result.status !== "skipped" && each.result.status !== test.expectedStatus));
      if (soFar && tries.length === 0) continue;
      const reason: string | undefined = reasonOf(test, around);
      const last: Try | undefined = tries.at(-1);
      // Two tests of one name are told apart by what they stand in.
      const twin: boolean = proofs.some((other) => other !== test && other.title === test.title && other.parent.project() === test.parent.project());
      const latest: Told = this.flowOf(test, last, twin, { tries: tries.length, ...(reason !== undefined && { reason }) });
      told.push(latest, ...tries.slice(0, -1).map((each, index) => this.flowOf(test, each, twin, { tries: index + 1, triedAgain: true })));
    }
    return { told, otherFailures };
  }

  private flowOf(test: TestCase, one: Try | undefined, twin: boolean, about: { tries: number; triedAgain?: true; reason?: string }): Told {
    const record: ProofRecord = one?.record ?? nothing;
    const result: TestResult | undefined = one?.result;
    const error: string | undefined = one?.broken ?? result?.errors.map((each) => each.message ?? each.value).find((each) => each !== undefined);
    const claim: string | undefined = claimOf(test);
    const within: string[] = test.titlePath().slice(3, -1).filter((title) => title !== "");
    const baseUrl: string = this.baseUrlOf(test, record);
    const elsewhere: RunStamp | undefined =
      this.versions.has(baseUrl) && this.address !== baseUrl
        ? { against: this.against, baseUrl, ...this.versionAt(baseUrl), startedAt: this.startedAt.toISOString() }
        : undefined;
    const flow: ProvenFlow = provenFlow({
      id: [...test.titlePath().slice(1).filter((title) => title !== ""), ...(test.repeatEachIndex > 0 ? [`time ${test.repeatEachIndex + 1}`] : [])].join(" › "),
      ...(elsewhere && { recorded: elsewhere }),
      flow: flowName(specFileOf(test)),
      title: record.scenario ? `${record.scenario.group} › ${record.scenario.name}` : claim ? `${claim} › ${test.title}` : twin ? [...within, test.title].join(" › ") : test.title,
      ...describedBy(test),
      project: test.parent.project()?.name || "default",
      status: result?.status ?? "unrun",
      // Read at the end: a test can mark itself while it runs.
      expected: expectedOf(test),
      ...(knownFor(test) !== undefined && { known: knownFor(test)! }),
      ...(error !== undefined && { error }),
      ...about,
      // `variations()` tells the group through the recording. One that never ran is placed by its title.
      record: record.scenario || !claim ? record : { ...record, scenario: variationOf(test)! },
      ...(one?.video !== undefined && { video: one.video }),
      extraVideos: one?.extraVideos ?? [],
      searched: one?.known ? "known" : "shapes",
      again: commandOf(test, { file: specFileOf(test), flow: flowName(specFileOf(test)), configFile: this.configFile, projects: this.projects }),
    });
    // What was seen is gone, so nothing can be said to be proved.
    return { record, flow: one?.broken === undefined ? flow : { ...flow, verdict: "failed", error: one.broken } };
  }

  async onEnd(result?: FullResult): Promise<{ status: FullResult["status"] } | undefined> {
    const { folder } = this;
    if (!folder) return undefined;
    const { told, otherFailures } = this.told(result?.status ?? "passed");
    const missing: string | undefined = missingBrowser(told);
    if (told.length === 0 || missing !== undefined) {
      rmSync(folder, { recursive: true, force: true });
      if (missing !== undefined) process.stderr.write(`\n${missing}\n`);
      tell(missing !== undefined ? { noBrowser: true } : otherFailures > 0 ? { failed: true } : this.isShard && this.suite?.allTests().length === 0 ? { emptyShard: true } : {});
      return undefined;
    }

    const run: ProofRun = searched(
      folder,
      {
        ...this.clean(this.runOf(await this.withLanes(told))),
        ...(otherFailures > 0 && { otherFailures }),
      },
      this.known,
      this.harmless,
    );
    const browser: Browser | undefined = this.video || this.inline ? await this.ownBrowser() : undefined;
    let written: ProofRun;
    try {
      if (this.video && browser) await this.exportVideos(browser, folder, run);
      written = await this.write(folder, run, browser);
    } finally {
      await browser?.close();
    }
    rmSync(this.parts, { recursive: true, force: true });
    clearInterval(this.going);
    rmSync(join(folder, goingFile), { force: true });
    const beside: string = this.before === undefined ? "" : this.compare(folder, this.before);
    if (beside !== "") written = runIn(folder);

    process.stdout.write(`\n${endingOf(written)}\n${beside}${contentsText(written)}\n${this.elsewhere}Proof player: ${join(folder, "index.html")}\n`);
    const into: "updated" | "unsafe" | "unchanged" = this.into === undefined ? "updated" : this.updateInto(this.into, folder, result?.status === "interrupted");
    const failed: boolean = runFails(run.flows) || into === "unchanged" || otherFailures > 0;
    // The player that was updated may have held a secret before.
    const unsafe: boolean = isUnsafe(written) || into === "unsafe";
    tell({ player: true, ...(failed && { failed }), ...(unsafe && { unsafe }) });
    // Playwright calls a run passed when nothing ran, or when a flow caught its own failed check.
    return result?.status === "passed" && (failed || unsafe) ? { status: "failed" } : undefined;
  }

  /** Writes the run's files, with as much as fits inside index.html. */
  private async write(folder: string, run: ProofRun, browser: Browser | undefined): Promise<ProofRun> {
    const films: string[] = filmsOf(run.flows);
    const filmed: number = sizeOf(folder, films);
    const fits: boolean = filmed <= mostInlined;
    const media = this.inline && fits ? inlined(folder, run.flows) : [];
    const pages = this.inline ? inlinedPages(folder, run.flows) : [];
    const pictures = this.inline ? await inlinedPictures(folder, picturesOf(run.flows), browser) : [];
    const player = playerDataOf(run, { media, pages, pictures, ...(this.theme !== undefined && { theme: this.theme }) });
    const beside: number = this.inline ? (fits ? 0 : filmed) : sizeOf(folder, [...films, ...filesBeside(run.flows)]);
    const bytes: number = pageOf({ ...player, media: [] }).length + media.reduce((total, each) => total + each.base64.length, 0) + beside;
    const sized: ProofRun = { ...run, bytes };
    writeWhole(join(folder, "index.html"), pageOf({ ...player, run: sized }));
    writeWhole(join(folder, "summary.md"), summaryOf(sized));
    writeWhole(join(folder, "run.json"), JSON.stringify(sized, null, 2));
    // Only now that the player holds them.
    for (const { file } of media) rmSync(join(folder, file), { force: true });
    if (this.inline && !fits) process.stdout.write("The recordings are too large for one page, so they are beside it: share the whole folder.\n");
    return sized;
  }

  /** For the pictures and the videos. Without it the pictures go in at their full size. */
  private async ownBrowser(): Promise<Browser | undefined> {
    try {
      return await openBrowser(this.launch);
    } catch (error) {
      process.stderr.write(`No browser for the pictures${this.video ? " and videos" : ""}: ${lineOf(error)}\n`);
      return undefined;
    }
  }

  /** Puts the recordings of the version before beside this run's own, and says what changed. */
  private compare(folder: string, before: string): string {
    try {
      const { compared, changes, alone, apart }: Update = updateProofs(folder, { before, fresh: true, look: (flow, pageOf) => lookedThrough(flow, pageOf, this.known, this.harmless) });
      return [
        ...(compared.length > 0 ? [`Compared with ${before}:`] : [`Nothing to compare: ${before} has none of these proofs.`]),
        ...compared.flatMap((name) => [`  ${name}`, ...changes.get(name)!.map((line) => `    ${line}`)]),
        ...(compared.length > 0 ? alone.map((name) => `  ${name}: no recording there to compare with`) : []),
        ...(apart ? ["The recordings of both are too large for one page, so they are beside it: share the whole folder."] : []),
        "",
      ].join("\n");
    } catch (error) {
      return `Not compared with ${before}: ${lineOf(error)}\n`;
    }
  }

  /** What came of the player to update. */
  private updateInto(into: string, folder: string, interrupted: boolean): "updated" | "unsafe" | "unchanged" {
    if (interrupted) {
      process.stderr.write(`The run was interrupted, so ${into} is unchanged.\n`);
      return "unchanged";
    }
    try {
      const update = updateProofs(into, { from: folder });
      process.stdout.write(describeUpdate(update));
      return update.unsafe ? "unsafe" : "updated";
    } catch (error) {
      process.stderr.write(`${into} was not updated: ${lineOf(error)}\n`);
      return "unchanged";
    }
  }

  /** Something broke before or around the tests, such as a flow that doesn't load. Playwright prints it. */
  onError({ message = "" }: TestError): void {
    if (!message.includes("No tests found")) tell({ broken: true });
  }

  printsToStdio(): boolean {
    return false;
  }

  private async exportVideos(browser: Browser, folder: string, run: ProofRun): Promise<void> {
    try {
      const written = await exportRun(browser, folder, run, {
        // The player isn't written yet, so the theme can't be read from it.
        ...(this.theme !== undefined && { theme: this.theme }),
        log: (line) => process.stdout.write(`Video export · ${line}\n`),
      });
      if (written.length) process.stdout.write(`Exported ${written.length} video${written.length === 1 ? "" : "s"} to ${join(folder, "videos")}\n`);
    } catch (error) {
      process.stderr.write(`The video export failed: ${String(error)}\n`);
    }
  }

  private async withLanes(told: Told[]): Promise<ProvenFlow[]> {
    const { read, standIn } = (await this.trailRead) ?? {};
    if (!read) return told.map(({ flow }) => flow);

    const offsets = new Map<string, Promise<number>>();
    return Promise.all(
      told.map(async ({ flow, record }) => {
        if (record.zeroAt === undefined || record.endedAt === undefined) return flow;
        const baseUrl: string = flow.recorded?.baseUrl ?? this.address;
        if (!offsets.has(baseUrl)) offsets.set(baseUrl, clockOffset(baseUrl));
        const offset: number = await offsets.get(baseUrl)!;
        const from: number = Math.min(record.openedAt ?? record.zeroAt, record.zeroAt) + offset - margin;
        const until: number = Math.min(record.endedAt + offset + margin, from + longest);
        try {
          const rows = await read({
            baseUrl,
            traceIds: record.traces.map((trace) => trace.traceId),
            from: new Date(from).toISOString(),
            until: new Date(until).toISOString(),
          });
          const server = placed(rows, record.events, record.zeroAt, offset, record.traces);
          const all = [...flow.trail, ...server].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
          return { ...flow, trail: all, trailRead: true, ...(standIn && { trailStandIn: true as const }) };
        } catch (error) {
          process.stderr.write(`The server lane of ${flow.flow} was not read: ${lineOf(error)}\n`);
          return { ...flow, trailFailed: `The server lane could not be read: ${lineOf(error)}` };
        }
      }),
    );
  }
}
