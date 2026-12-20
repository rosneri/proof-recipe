import type { BrowserContext, Page, Route, TestInfo } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { tailHold, waitBeforeNext } from "./hold.js";
import { shotName } from "./shots.js";
import type {
  ProofEvent,
  ProofEventKind,
  ProofRecord,
  Scenario,
  StepTrace,
  TrailRow,
} from "./types.js";

/** The attachment the narrator writes its record to, read by the reporter. */
export const recordName = "proof.json";

export interface Proof {
  /** A step the flow takes. Starts a new trace id for the server lane. */
  step(text: string): Promise<void>;
  /** Context for the viewer (who is signed in, why we wait). */
  hint(text: string): Promise<void>;
  /** Awaits the assertion; records "check" when it holds, "fail" (and rethrows) when it breaks. */
  check(text: string, assertion: Promise<unknown>): Promise<void>;
  /**
   * Puts a row on the timeline under the current step, for work the server lane can't see
   * (a call to another system, a job the test triggers, a database read).
   */
  note(name: string, detail?: Record<string, string>, effect?: string): void;
  /**
   * Runs `work`, timing it, and puts it on the timeline with its outcome. Returns its value and
   * rethrows its error. `result` turns the value into details to show.
   */
  track<T>(name: string, work: () => Promise<T> | T, options?: TrackOptions<T>): Promise<T>;
}

export interface TrackOptions<T> {
  effect?: string;
  detail?: Record<string, string>;
  result?: (value: T) => Record<string, string>;
}

export interface NarratorOptions {
  /** Requests to this origin carry a W3C traceparent, one trace per step. Leave out for none. */
  origin?: string;
  /** Screenshot the shown page at each step, hint and check. Default: true. */
  screenshots?: boolean;
  /** The variation of a claim this test is, written into the record for the reporter. */
  scenario?: Scenario;
}

/**
 * The core of a proof, for any fixture that opens its own browser contexts: hand it each
 * context with `watch`, give the test `proof`, and call `finish` when the test is done.
 */
export interface Narrator {
  readonly proof: Proof;
  /** Starts watching a context: stamps traces and, for the shown one, starts the video clock. */
  watch(name: string, context: BrowserContext, options?: { shown?: boolean }): Promise<void>;
  /** Waits out the tail hold, so the last thing said stays on the video. */
  hold(): Promise<void>;
  /** Attaches the record for the reporter. `shown` names the actor whose video is the proof's. */
  finish(shown: string): Promise<ProofRecord>;
}

function firstLine(text: string): string {
  return text.split("\n").find((line) => line.trim() !== "")?.trim() ?? text;
}

function newTraceId(): string {
  return randomBytes(16).toString("hex");
}

function traceparentOf(traceId: string): string {
  return `00-${traceId}-${randomBytes(8).toString("hex")}-01`;
}

export function narrator(testInfo: TestInfo, options: NarratorOptions = {}): Narrator {
  const events: ProofEvent[] = [];
  const traces: StepTrace[] = [];
  const lane: TrailRow[] = [];
  const actors: string[] = [];
  const screenshots: boolean = options.screenshots ?? true;
  let shownContext: BrowserContext | undefined;
  let zero: number | undefined;
  let last: number | undefined;
  let traceId: string = newTraceId();

  function seconds(): number {
    return zero === undefined ? 0 : Math.max(0, (Date.now() - zero) / 1000);
  }

  async function shoot(name: string): Promise<string | undefined> {
    if (!screenshots) return undefined;
    const page: Page | undefined = shownContext
      ?.pages()
      .filter((each) => !each.isClosed())
      .at(-1);
    if (!page) return undefined;
    try {
      const path: string = testInfo.outputPath(name);
      await page.screenshot({ path, timeout: 2_000, caret: "initial" });
      await testInfo.attach(name, { path, contentType: "image/png" });
      return name;
    } catch {
      return undefined;
    }
  }

  async function say(kind: ProofEventKind, text: string): Promise<void> {
    if (last !== undefined) await sleep(waitBeforeNext(Date.now() - last));
    last = Date.now();
    const event: ProofEvent = { at: seconds(), kind, text, takenAt: new Date(last).toISOString() };
    const shot: string | undefined = await shoot(shotName(events.length));
    events.push(shot === undefined ? event : { ...event, shot });
  }

  async function stamped(route: Route): Promise<void> {
    await route.continue({
      headers: { ...route.request().headers(), traceparent: traceparentOf(traceId) },
    });
  }

  async function watch(
    name: string,
    context: BrowserContext,
    watched: { shown?: boolean } = {},
  ): Promise<void> {
    if (!actors.includes(name)) actors.push(name);
    if (watched.shown) {
      shownContext = context;
      if (context.pages().length > 0) zero ??= Date.now();
      else context.once("page", () => (zero ??= Date.now()));
    }
    const origin: string | undefined = options.origin;
    if (origin) await context.route((url) => url.origin === origin, stamped);
  }

  async function check(text: string, assertion: Promise<unknown>): Promise<void> {
    try {
      await assertion;
    } catch (error) {
      const message: string = error instanceof Error ? error.message : String(error);
      await say("fail", `${text}: ${firstLine(message)}`);
      throw error;
    }
    await say("check", text);
  }

  async function step(text: string): Promise<void> {
    await say("step", text);
    traceId = newTraceId();
    traces.push({ step: traces.length, traceId });
  }

  async function hint(text: string): Promise<void> {
    await say("hint", text);
  }

  function noted(row: Omit<TrailRow, "step" | "source" | "at">, at: number = Date.now()): void {
    const step: number = Math.max(0, traces.length - 1);
    lane.push({ ...row, at: new Date(at).toISOString(), step, source: "test" });
  }

  function note(name: string, detail?: Record<string, string>, effect: string = "note"): void {
    noted({ name, effect, actor: "test", ...(detail && { detail }) });
  }

  async function track<T>(
    name: string,
    work: () => Promise<T> | T,
    trackOptions: TrackOptions<T> = {},
  ): Promise<T> {
    const started: number = Date.now();
    const base = { name, effect: trackOptions.effect ?? "note", actor: "test" };
    try {
      const value: T = await work();
      noted(
        {
          ...base,
          outcome: "done",
          milliseconds: Date.now() - started,
          detail: { ...trackOptions.detail, ...trackOptions.result?.(value) },
        },
        started,
      );
      return value;
    } catch (error) {
      const message: string = error instanceof Error ? error.message : String(error);
      noted(
        {
          ...base,
          outcome: "failed",
          milliseconds: Date.now() - started,
          detail: { ...trackOptions.detail, error: firstLine(message) },
        },
        started,
      );
      throw error;
    }
  }

  async function hold(): Promise<void> {
    if (last !== undefined) await sleep(Math.max(0, tailHold - (Date.now() - last)));
  }

  async function finish(shown: string): Promise<ProofRecord> {
    const record: ProofRecord = {
      shown,
      ...(options.scenario && { scenario: options.scenario }),
      events: [...events],
      ...(zero !== undefined && { zeroAt: zero }),
      endedAt: Date.now(),
      actors: [...actors],
      traces: [...traces],
      lane: [...lane],
    };
    await testInfo.attach(recordName, {
      body: JSON.stringify(record),
      contentType: "application/json",
    });
    return record;
  }

  return { proof: { step, hint, check, note, track }, watch, hold, finish };
}
