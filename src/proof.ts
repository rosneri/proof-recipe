import {
  test as base,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
  type Route,
  type TestInfo,
} from "@playwright/test";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { tailHold, waitBeforeNext } from "./hold";
import { shotName } from "./shots";
import type { ProofEvent, ProofEventKind, ProofRecord, StepTrace, TrailRow } from "./types";

export { expect } from "@playwright/test";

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

export interface Actors {
  /** Opens a recorded browser context for this actor (signed in if `signedIn` names a state for it). */
  open(name: string): Promise<Page>;
}

export interface RecordingSize {
  width: number;
  height: number;
}

export interface ProofOptions {
  /** The actor whose recording is the proof's video. Defaults to the first one opened. */
  shown: string | undefined;
  /** Video size; set it equal to the viewport for a sharp recording. */
  recordingSize: RecordingSize | undefined;
  /** Actor name → Playwright storage state file, written by the setup project. */
  signedIn: Record<string, string>;
  /** Stamp a W3C traceparent on every request to baseURL, one trace per step. */
  stampTraces: boolean;
}

interface Opened {
  name: string;
  context: BrowserContext;
  page: Page;
}

interface Session {
  proof: Proof;
  actors: Actors;
  finish(): Promise<void>;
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

function sessionOf(
  browser: Browser,
  contextOptions: BrowserContextOptions,
  options: ProofOptions,
  testInfo: TestInfo,
): Session {
  const events: ProofEvent[] = [];
  const opened: Opened[] = [];
  const traces: StepTrace[] = [];
  const lane: TrailRow[] = [];
  const origin: string | undefined = contextOptions.baseURL
    ? new URL(contextOptions.baseURL).origin
    : undefined;
  let shown: string | undefined = options.shown;
  let zero: number | undefined;
  let last: number | undefined;
  let traceId: string = newTraceId();

  function seconds(): number {
    return zero === undefined ? 0 : Math.max(0, (Date.now() - zero) / 1000);
  }

  async function shoot(name: string): Promise<string | undefined> {
    const page: Page | undefined = opened
      .find((each) => each.name === shown)
      ?.context.pages()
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

  async function open(name: string): Promise<Page> {
    const already: Opened | undefined = opened.find((each) => each.name === name);
    if (already) return already.page;

    const state: string | undefined = options.signedIn[name];
    if (state !== undefined && !existsSync(state)) {
      throw new Error(`No saved sign-in for "${name}" at ${state}: run the setup project first.`);
    }

    const context: BrowserContext = await browser.newContext({
      ...contextOptions,
      ...(state !== undefined && { storageState: state }),
      recordVideo: {
        dir: testInfo.outputDir,
        ...(options.recordingSize && { size: options.recordingSize }),
      },
    });

    shown ??= name;
    if (name === shown) context.once("page", () => (zero = Date.now()));
    if (options.stampTraces && origin) {
      await context.route((url) => url.origin === origin, stamped);
    }

    const page: Page = await context.newPage();
    opened.push({ name, context, page });
    return page;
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

  function currentStep(): number {
    return Math.max(0, traces.length - 1);
  }

  function noted(row: Omit<TrailRow, "step" | "source" | "at">, at: number = Date.now()): void {
    lane.push({ ...row, at: new Date(at).toISOString(), step: currentStep(), source: "test" });
  }

  function note(name: string, detail?: Record<string, string>, effect: string = "note"): void {
    noted({ name, effect, actor: "test", ...(detail && { detail }) });
  }

  async function track<T>(
    name: string,
    work: () => Promise<T> | T,
    options: TrackOptions<T> = {},
  ): Promise<T> {
    const started: number = Date.now();
    const base = { name, effect: options.effect ?? "note", actor: "test" };
    try {
      const value: T = await work();
      noted(
        {
          ...base,
          outcome: "done",
          milliseconds: Date.now() - started,
          detail: { ...options.detail, ...options.result?.(value) },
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
          detail: { ...options.detail, error: firstLine(message) },
        },
        started,
      );
      throw error;
    }
  }

  async function finish(): Promise<void> {
    if (last !== undefined) await sleep(Math.max(0, tailHold - (Date.now() - last)));
    const endedAt: number = Date.now();

    for (const each of opened) {
      await each.context.close();
      const video: string | undefined = await each.page.video()?.path();
      if (video) {
        await testInfo.attach(`${each.name}.webm`, { path: video, contentType: "video/webm" });
      }
    }

    const record: ProofRecord = {
      shown: shown ?? "none",
      events,
      ...(zero !== undefined && { zeroAt: zero }),
      endedAt,
      actors: opened.map((each) => each.name),
      traces,
      lane,
    };
    await testInfo.attach(recordName, {
      body: JSON.stringify(record),
      contentType: "application/json",
    });
  }

  return { proof: { step, hint, check, note, track }, actors: { open }, finish };
}

interface Fixtures {
  session: Session;
  proof: Proof;
  actors: Actors;
}

export const test = base.extend<ProofOptions & Fixtures>({
  shown: [undefined, { option: true }],
  recordingSize: [undefined, { option: true }],
  signedIn: [{}, { option: true }],
  stampTraces: [true, { option: true }],

  async session(
    {
      browser,
      baseURL,
      viewport,
      locale,
      timezoneId,
      colorScheme,
      isMobile,
      hasTouch,
      userAgent,
      deviceScaleFactor,
      shown,
      recordingSize,
      signedIn,
      stampTraces,
    },
    use,
    testInfo,
  ) {
    const contextOptions: BrowserContextOptions = {
      baseURL,
      viewport,
      locale,
      timezoneId,
      colorScheme,
      isMobile,
      hasTouch,
      userAgent,
      deviceScaleFactor,
    };
    const session: Session = sessionOf(
      browser,
      contextOptions,
      { shown, recordingSize, signedIn, stampTraces },
      testInfo,
    );
    await use(session);
    await session.finish();
  },

  async proof({ session }, use) {
    await use(session.proof);
  },

  async actors({ session }, use) {
    await use(session.actors);
  },
});
