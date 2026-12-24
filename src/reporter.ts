import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestResult,
  TestStep,
} from "@playwright/test/reporter";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { flowName, provenFlow, runFolderName } from "./folder.js";
import { gathered, safeName, type Gathered } from "./gather.js";
import { clockOffset, placed } from "./place.js";
import { describeUpdate, playerFolder, updateProofs } from "./update.js";
import { pagesOf } from "./diagram.js";
import { exportRun } from "./export.js";
import { filmsOf, inlined, inlinedPages, inlinedShots, mostInlined, sizeOf, writeWhole } from "./media.js";
import { playerOf } from "./player.js";
import { hasTrail } from "./narrator.js";
import { partsFolder } from "./parts.js";
import { counted, headlineOf, runFails, saidOf } from "./result.js";
import { withForks } from "./scenarios.js";
import { summaryOf } from "./summary.js";
import { isProof, reasonOf, specFileOf, type Around } from "./tests.js";
import type { ProofRecord, ProofRun, ProvenFlow, ReadTrail, RunStamp } from "./types.js";
import { notKnown, versionOf, type Version } from "./version.js";

export interface ProofReporterOptions {
  /** Where run folders go. Default: ./out */
  out?: string;
  /** A `ReadTrail`, or the path of a module exporting `readTrail`. Leave out for no server lane. */
  trail?: string | ReadTrail;
  /** The label of where it ran (local, staging…). Default: PROOF_AGAINST or "local". */
  against?: string;
  /** Put the recordings and HTML captures inside index.html so the file alone plays. Default: true. */
  inline?: boolean;
  /** Also export each flow as a video with its steps, checks and server lane drawn on (videos/). Default: PROOF_VIDEO=1. */
  video?: boolean;
  /** The version of the app under test, when you know it: a commit, a tag. Default: PROOF_COMMIT. */
  commit?: string;
  /** The app's own folder on this machine, to read its commit from. Default: PROOF_APP. */
  app?: string;
  /** An existing player (its folder or index.html) to put this run's proofs into. Default: PROOF_INTO. */
  into?: string;
}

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
  const file: string = isAbsolute(path) ? path : resolve(process.cwd(), path);
  const loaded = (await import(pathToFileURL(file).href)) as { readTrail?: ReadTrail; standIn?: boolean };
  if (typeof loaded.readTrail !== "function") throw new Error(`${path} does not export readTrail.`);
  return { read: loaded.readTrail, standIn: loaded.standIn === true };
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
  private readonly tries = new Map<TestCase, Try[]>();
  private gatheredSoFar = 0;
  private suite: Suite | undefined;
  private maxFailures = 0;
  private readonly against: string;
  private readonly root: string;
  private readonly trail: string | ReadTrail | undefined;
  private readonly inline: boolean;
  private readonly video: boolean;
  private readonly into: string | undefined;
  private readonly commit: string | undefined;
  private readonly app: string | undefined;
  /** Each address this run proved against, and which version it found there. */
  private readonly versions = new Map<string, Version>();
  /** Undefined when Playwright only lists the tests. */
  private folder: string | undefined;
  private lookedAt = 0;
  private drafted = { at: 0, took: 0 };

  constructor(options: ProofReporterOptions = {}) {
    this.against = options.against ?? process.env.PROOF_AGAINST ?? "local";
    this.root = resolve(options.out ?? process.env.PROOF_OUT ?? "out");
    this.trail = options.trail ?? process.env.PROOF_TRAIL;
    // The workers inherit this. Tagging has no use without a lane to fill.
    process.env[hasTrail] = this.trail ? "1" : "0";
    this.inline = options.inline ?? process.env.PROOF_INLINE !== "0";
    this.video = options.video ?? process.env.PROOF_VIDEO === "1";
    this.commit = options.commit ?? (process.env.PROOF_COMMIT || undefined);
    this.app = options.app ?? (process.env.PROOF_APP || undefined);
    const into: string | undefined = options.into ?? (process.env.PROOF_INTO || undefined);
    // Said before anything is recorded, not after.
    this.into = into === undefined ? undefined : playerFolder(into);
  }

  onBegin(config: FullConfig, suite: Suite): void {
    this.suite = suite;
    this.maxFailures = config.maxFailures;
    if (process.argv.includes("--list")) return;
    this.folder = this.claimed();
    // The workers write straight into this run's own folder.
    process.env[partsFolder] = this.parts;
  }

  /** A new folder. Names are to the minute, and another run may be asking for the same one now. */
  private claimed(): string {
    mkdirSync(this.root, { recursive: true });
    const name: string = runFolderName(this.startedAt, safeName(this.against));
    for (let n = 1; ; n += 1) {
      const folder: string = join(this.root, n === 1 ? name : `${name}-${n}`);
      try {
        mkdirSync(folder);
        return folder;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
  }

  private get parts(): string {
    return join(this.folder ?? this.root, "parts");
  }

  /** Looked up until it is found, while the app is still running. */
  private versionAt(baseUrl: string): Version {
    let version: Version | undefined = this.versions.get(baseUrl);
    if (!version || version.commit === notKnown) {
      version = versionOf({ baseUrl, ...(this.commit !== undefined && { commit: this.commit }), ...(this.app !== undefined && { appFolder: this.app }) });
      this.versions.set(baseUrl, version);
    }
    return version;
  }

  private baseUrlOf(test: TestCase): string {
    return String(test.parent.project()?.use.baseURL ?? "");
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
      const found: Gathered | undefined = gathered(this.folder, this.parts, test.id, result, prefix);
      if (found) this.versionAt(this.baseUrlOf(test));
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
        ...this.runOf(told.map((each) => each.flow)),
        unfinished: { done: this.tries.size, of: this.suite?.allTests().length ?? this.tries.size },
      };
      writeWhole(join(this.folder, "index.html"), playerOf(run));
      writeWhole(join(this.folder, "run.json"), JSON.stringify(run, null, 2));
    } catch (error) {
      process.stderr.write(`The unfinished player was not written: ${lineOf(error)}\n`);
    }
    this.drafted = { at: Date.now(), took: Date.now() - started };
  }

  /** The run around these proofs. A proof against another address than the first one says so itself. */
  private runOf(flows: ProvenFlow[]): ProofRun {
    const [baseUrl, version] = [...this.versions][0] ?? ["", undefined];
    return {
      against: this.against,
      baseUrl,
      ...(version ?? this.versionAt("")),
      startedAt: this.startedAt.toISOString(),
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
      const tries: Try[] = this.tries.get(test) ?? [];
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
    const claim: string | undefined = test.location.file === specFileOf(test) ? undefined : test.parent.parent?.title;
    const within: string[] = test.titlePath().slice(3, -1).filter((title) => title !== "");
    const baseUrl: string = this.baseUrlOf(test);
    const elsewhere: RunStamp | undefined =
      this.versions.has(baseUrl) && [...this.versions.keys()][0] !== baseUrl
        ? { against: this.against, baseUrl, ...this.versionAt(baseUrl), startedAt: this.startedAt.toISOString() }
        : undefined;
    const flow: ProvenFlow = provenFlow({
      id: test.titlePath().slice(1).filter((title) => title !== "").join(" › "),
      ...(elsewhere && { recorded: elsewhere }),
      flow: flowName(specFileOf(test)),
      title: record.scenario ? `${record.scenario.group} › ${record.scenario.name}` : claim ? `${claim} › ${test.title}` : twin ? [...within, test.title].join(" › ") : test.title,
      ...describedBy(test),
      project: test.parent.project()?.name || "default",
      status: result?.status ?? "unrun",
      // Read at the end: a test can mark itself while it runs.
      expected: expectedOf(test),
      ...(error !== undefined && { error }),
      ...about,
      // `variations()` tells the group through the recording. One that never ran is placed by its title.
      record: record.scenario || !claim ? record : { ...record, scenario: { group: claim, name: test.title } },
      ...(one?.video !== undefined && { video: one.video }),
      extraVideos: one?.extraVideos ?? [],
    });
    // What was seen is gone, so nothing can be said to be proved.
    return { record, flow: one?.broken === undefined ? flow : { ...flow, verdict: "failed", error: one.broken } };
  }

  async onEnd(result?: FullResult): Promise<{ status: FullResult["status"] } | undefined> {
    const { folder } = this;
    if (!folder) return undefined;
    const { told, otherFailures } = this.told(result?.status ?? "passed");
    if (told.length === 0) {
      rmSync(folder, { recursive: true, force: true });
      return undefined;
    }

    const run: ProofRun = {
      ...this.runOf(await this.withLanes(told)),
      ...(otherFailures > 0 && { otherFailures }),
    };

    if (this.video) await this.exportVideos(folder, run);
    const films: string[] = filmsOf(run.flows);
    const fits: boolean = sizeOf(folder, films) <= mostInlined;
    const inline: boolean = this.inline && fits;
    const pictured: string[] = run.flows.flatMap((flow) =>
      pagesOf(flow).flatMap((lane) => lane.nodes.flatMap((node) => (node.shot ? [node.shot] : []))),
    );
    const videos = inline ? inlined(folder, run.flows) : [];
    writeWhole(
      join(folder, "index.html"),
      playerOf(run, videos, this.inline ? inlinedPages(folder, run.flows) : [], this.inline ? inlinedShots(folder, pictured) : {}),
    );
    writeWhole(join(folder, "summary.md"), summaryOf(run));
    writeWhole(join(folder, "run.json"), JSON.stringify(run, null, 2));
    // Only now that the player holds them.
    for (const { file } of videos) rmSync(join(folder, file), { force: true });
    rmSync(this.parts, { recursive: true, force: true });

    process.stdout.write(`\n${endingOf(run)}\nProof player: ${join(folder, "index.html")}\n`);
    if (this.inline && !fits) process.stdout.write("The recordings are too large for one page, so they are beside it: share the whole folder.\n");
    const updated: boolean = this.into === undefined || this.updateInto(this.into, folder, result?.status === "interrupted");
    // Playwright calls a run passed when nothing ran, or when a flow caught its own failed check.
    return result?.status === "passed" && (runFails(run.flows) || !updated) ? { status: "failed" } : undefined;
  }

  /** Whether the player was updated, or didn't have to be. */
  private updateInto(into: string, folder: string, interrupted: boolean): boolean {
    if (interrupted) {
      process.stderr.write(`The run was interrupted, so ${into} is unchanged.\n`);
      return false;
    }
    try {
      process.stdout.write(describeUpdate(updateProofs(into, { from: folder })));
      return true;
    } catch (error) {
      process.stderr.write(`${into} was not updated: ${lineOf(error)}\n`);
      return false;
    }
  }

  printsToStdio(): boolean {
    return false;
  }

  private async exportVideos(folder: string, run: ProofRun): Promise<void> {
    const { chromium } = await import("@playwright/test");
    const executablePath: string | undefined = process.env.PROOF_CHROMIUM;
    try {
      const browser = await chromium.launch(executablePath ? { executablePath } : {});
      try {
        const written = await exportRun(browser, folder, run, {
          log: (line) => process.stdout.write(`Video export · ${line}\n`),
        });
        if (written.length) process.stdout.write(`Exported ${written.length} video${written.length === 1 ? "" : "s"} to ${join(folder, "videos")}\n`);
      } finally {
        await browser.close();
      }
    } catch (error) {
      process.stderr.write(`The video export failed: ${String(error)}\n`);
    }
  }

  private async withLanes(told: Told[]): Promise<ProvenFlow[]> {
    let trail: Trail | undefined;
    let failed: string | undefined;
    try {
      trail = await trailOf(this.trail);
    } catch (error) {
      failed = `The trail source did not load: ${lineOf(error)}`;
      process.stderr.write(`${failed}\n`);
    }
    const { read, standIn } = trail ?? {};
    if (!read) return told.map(({ flow }) => ({ ...flow, ...(failed !== undefined && flow.events.length > 0 && { trailFailed: failed }) }));

    const offsets = new Map<string, Promise<number>>();
    return Promise.all(
      told.map(async ({ flow, record }) => {
        if (record.zeroAt === undefined || record.endedAt === undefined) return flow;
        const baseUrl: string = flow.recorded?.baseUrl ?? [...this.versions.keys()][0] ?? "";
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
