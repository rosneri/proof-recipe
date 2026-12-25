import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestResult,
} from "@playwright/test/reporter";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { flowName, provenFlow, runFolderName } from "./folder.js";
import { clockOffset, placed } from "./place.js";
import { describeUpdate, updateProofs } from "./update.js";
import { pagesOf } from "./diagram.js";
import { exportRun } from "./export.js";
import { inlined, inlinedPages, inlinedShots } from "./media.js";
import { playerOf } from "./player.js";
import { hasTrail, recordName } from "./narrator.js";
import { placedShots } from "./shots.js";
import { withForks } from "./scenarios.js";
import { summaryOf } from "./summary.js";
import type { ProofRecord, ProofRun, ProvenFlow, ReadTrail } from "./types.js";

type Attachment = TestResult["attachments"][number];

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
  /** An existing player (its folder or index.html) to put this run's proofs into. Default: PROOF_INTO. */
  into?: string;
}

interface Ended {
  flow: ProvenFlow;
  record: ProofRecord;
}

const margin = 5_000;
const longest = 60 * 60 * 1000;

function commitOf(): string {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown";
  }
}

function recordOf(result: TestResult): ProofRecord {
  const attached: Attachment | undefined = result.attachments.find((a) => a.name === recordName);
  if (attached?.body === undefined) return { shown: "none", events: [], actors: [], traces: [] };
  return JSON.parse(attached.body.toString("utf8")) as ProofRecord;
}

/** The spec file a test is written in (a test made by `variations()` is located in this package). */
function specFileOf(test: TestCase): string {
  let suite: Suite | undefined = test.parent;
  while (suite && suite.type !== "file") suite = suite.parent;
  return suite?.location?.file ?? test.location.file;
}

async function trailReader(path: string | ReadTrail | undefined): Promise<ReadTrail | undefined> {
  if (typeof path === "function") return path;
  if (!path) return undefined;
  const file: string = isAbsolute(path) ? path : resolve(process.cwd(), path);
  const loaded = (await import(pathToFileURL(file).href)) as { readTrail?: ReadTrail };
  return loaded.readTrail;
}

export default class ProofReporter implements Reporter {
  private readonly startedAt = new Date();
  private readonly ended: Ended[] = [];
  private readonly against: string;
  private readonly root: string;
  private readonly trail: string | ReadTrail | undefined;
  private readonly inline: boolean;
  private readonly video: boolean;
  private readonly into: string | undefined;
  private baseUrl = "";
  private folder = "";

  constructor(options: ProofReporterOptions = {}) {
    this.against = options.against ?? process.env.PROOF_AGAINST ?? "local";
    this.root = resolve(options.out ?? process.env.PROOF_OUT ?? "out");
    this.trail = options.trail ?? process.env.PROOF_TRAIL;
    // The workers inherit this. Tagging has no use without a lane to fill.
    process.env[hasTrail] = this.trail ? "1" : "0";
    this.inline = options.inline ?? process.env.PROOF_INLINE !== "0";
    this.video = options.video ?? process.env.PROOF_VIDEO === "1";
    this.into = options.into ?? process.env.PROOF_INTO;
  }

  onBegin(config: FullConfig): void {
    const withUrl = config.projects.find((project) => project.use.baseURL);
    this.baseUrl = String(withUrl?.use.baseURL ?? "");
    // Folder names are to the minute: never write over an earlier run (it may be the player being updated).
    const name: string = runFolderName(this.startedAt, this.against);
    this.folder = join(this.root, name);
    for (let n = 2; existsSync(this.folder); n += 1) this.folder = join(this.root, `${name}-${n}`);
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const project: string = test.parent.project()?.name ?? "unknown";
    if (project === "setup") return;

    const recorded: ProofRecord = recordOf(result);
    const prefix = `${flowName(specFileOf(test))}-${project}-${this.ended.length + 1}`;
    mkdirSync(this.folder, { recursive: true });

    const attached = new Map<string, string>();
    for (const each of result.attachments) if (each.path) attached.set(each.name, each.path);
    const shots = placedShots(recorded.events, attached, prefix);
    for (const copy of shots.copies) {
      mkdirSync(dirname(join(this.folder, copy.to)), { recursive: true });
      copyFileSync(copy.from, join(this.folder, copy.to));
    }
    const record: ProofRecord = { ...recorded, events: shots.events };

    let video: string | undefined;
    const extraVideos: string[] = [];
    for (const each of result.attachments) {
      if (each.path === undefined || !each.name.endsWith(".webm")) continue;
      const file = `${prefix}-${each.name}`;
      copyFileSync(each.path, join(this.folder, file));
      if (each.name === `${record.shown}.webm` && video === undefined) video = file;
      else extraVideos.push(file);
    }

    this.ended.push({
      record,
      flow: provenFlow({
        flow: flowName(specFileOf(test)),
        title: record.scenario ? `${record.scenario.group} › ${record.scenario.name}` : test.title,
        description: test.annotations.find((each) => each.type === "description")?.description,
        project,
        passed: result.status === "passed",
        error: result.error?.message?.split("\n").find((line) => line.trim() !== "")?.trim(),
        record,
        video,
        extraVideos,
      }),
    });
  }

  async onEnd(result?: FullResult): Promise<void> {
    if (this.ended.length === 0) return;

    const run: ProofRun = {
      against: this.against,
      baseUrl: this.baseUrl,
      commit: commitOf(),
      startedAt: this.startedAt.toISOString(),
      flows: withForks(await this.withLanes()),
    };

    // Before inlining, which removes the recordings from the folder.
    if (this.video) await this.exportVideos(run);
    const videos = this.inline ? inlined(this.folder, run.flows) : [];
    const pages = this.inline ? inlinedPages(this.folder, run.flows) : [];
    const pictured: string[] = run.flows.flatMap((flow) =>
      pagesOf(flow).flatMap((lane) => lane.nodes.flatMap((node) => (node.shot ? [node.shot] : []))),
    );
    const shots = this.inline ? inlinedShots(this.folder, pictured) : {};
    writeFileSync(join(this.folder, "index.html"), playerOf(run, videos, pages, shots));
    writeFileSync(join(this.folder, "summary.md"), summaryOf(run));
    writeFileSync(join(this.folder, "run.json"), JSON.stringify(run, null, 2));
    process.stdout.write(`\nProof player: ${join(this.folder, "index.html")}\n`);
    if (this.into) this.updateInto(this.into, result?.status === "interrupted");
  }

  private updateInto(into: string, interrupted: boolean): void {
    if (interrupted) {
      process.stderr.write(`The run was interrupted, so ${into} is unchanged.\n`);
      return;
    }
    try {
      process.stdout.write(describeUpdate(updateProofs(into, { from: this.folder })));
    } catch (error) {
      process.stderr.write(`${into} was not updated: ${String(error)}\n`);
      process.exitCode = 1;
    }
  }

  printsToStdio(): boolean {
    return false;
  }

  private async exportVideos(run: ProofRun): Promise<void> {
    const { chromium } = await import("@playwright/test");
    const executablePath: string | undefined = process.env.PROOF_CHROMIUM;
    try {
      const browser = await chromium.launch(executablePath ? { executablePath } : {});
      try {
        const written = await exportRun(browser, this.folder, run, {
          log: (line) => process.stdout.write(`Video export · ${line}\n`),
        });
        if (written.length) process.stdout.write(`Exported ${written.length} video${written.length === 1 ? "" : "s"} to ${join(this.folder, "videos")}\n`);
      } finally {
        await browser.close();
      }
    } catch (error) {
      process.stderr.write(`The video export failed: ${String(error)}\n`);
    }
  }

  private async withLanes(): Promise<ProvenFlow[]> {
    const flows: ProvenFlow[] = this.ended.map((each) => each.flow);
    let read: ReadTrail | undefined;
    try {
      read = await trailReader(this.trail);
    } catch (error) {
      process.stderr.write(`The trail source did not load: ${String(error)}\n`);
    }
    if (!read) return flows;

    const offset: number = await clockOffset(this.baseUrl);
    const reader: ReadTrail = read;

    return Promise.all(
      this.ended.map(async ({ flow, record }) => {
        if (record.zeroAt === undefined || record.endedAt === undefined) return flow;
        const from: number = (record.openedAt ?? record.zeroAt) + offset - margin;
        const until: number = Math.min(record.endedAt + offset + margin, from + longest);
        try {
          const rows = await reader({
            baseUrl: this.baseUrl,
            traceIds: record.traces.map((trace) => trace.traceId),
            from: new Date(from).toISOString(),
            until: new Date(until).toISOString(),
          });
          const server = placed(rows, record.events, record.zeroAt, offset, record.traces);
          const trail = [...flow.trail, ...server].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
          return { ...flow, trail, trailRead: true };
        } catch (error) {
          process.stderr.write(`The server lane of ${flow.flow} was not read: ${String(error)}\n`);
          return flow;
        }
      }),
    );
  }
}
