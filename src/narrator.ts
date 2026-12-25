import type { BrowserContext, Page, TestInfo } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { tailHold, waitBeforeNext } from "./hold.js";
import { capturePage } from "./capture.js";
import { rememberLoaded, type Loaded } from "./loaded.js";
import { htmlName, shotName } from "./shots.js";
import { tagRequests, type Tagging } from "./tag.js";
import type {
  PageVisit,
  ProofEvent,
  ProofEventKind,
  ProofRecord,
  Scenario,
  Severity,
  StepTrace,
  TrailRow,
} from "./types.js";

/** The attachment the narrator writes its record to, read by the reporter. */
export const recordName = "proof.json";

/** Set by the reporter for the workers it starts: this run has a trail, so requests are worth tagging. */
export const hasTrail = "PROOF_HAS_TRAIL";

export interface CheckOptions {
  /** How much the check matters: "critical", "major" (the default) or "minor". */
  severity?: Severity;
}

export interface Proof {
  /**
   * A step the flow takes. Starts a new trace id for the server lane. Name the `actor` who acts
   * in it when several are open; otherwise it is the first one to navigate or send a request.
   */
  step(text: string, options?: StepOptions): Promise<void>;
  /** Context for the viewer (who is signed in, why we wait). */
  hint(text: string): Promise<void>;
  /** Awaits the assertion; records "check" when it holds, "fail" (and rethrows) when it breaks. */
  check(text: string, assertion: Promise<unknown>, options?: CheckOptions): Promise<void>;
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
  /**
   * Captures the shown page as HTML now, with a label, and marks the moment on the timeline.
   * Parts HTML can't hold (WebGL, video, a frame that refuses) are kept as photos.
   */
  snapshot(text: string): Promise<void>;
}

export interface StepOptions {
  actor?: string;
}

/**
 * Which moments are captured as HTML besides `proof.snapshot`: only the failing check,
 * every check and the failure, every step, hint and check, or none.
 */
export type HtmlMoments = "fails" | "checks" | "all" | false;

export interface TrackOptions<T> {
  effect?: string;
  detail?: Record<string, string>;
  result?: (value: T) => Record<string, string>;
}

export interface NarratorOptions {
  /** Requests to this origin carry a W3C traceparent, one trace per step. Leave out for none. */
  origin?: string;
  /** Other addresses to tag, such as an API on its own host. Only those that accept the header are. */
  alsoTag?: string[];
  /** Screenshot the shown page at each step, hint and check. Default: true. */
  screenshots?: boolean;
  /** Also capture the page as HTML at these moments. Default: "fails". */
  html?: HtmlMoments;
  /** Selectors whose content is blanked in HTML captures (screenshots are not changed). */
  mask?: string[];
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
  watch(name: string, context: BrowserContext, options?: WatchOptions): Promise<void>;
  /** Starts a deferred video and its clock, once. Without `start` in `watch` it does nothing. */
  startVideo(): Promise<void>;
  /** Waits out the tail hold, so the last thing said stays on the video. */
  hold(): Promise<void>;
  /** Attaches the record for the reporter. `shown` names the actor whose video is the proof's. */
  finish(shown: string): Promise<ProofRecord>;
}

export interface WatchOptions {
  shown?: boolean;
  /**
   * Starts the shown actor's video later than its first page: called once, by `startVideo` or by
   * the first check, and the video clock starts when it returns.
   */
  start?: () => Promise<void>;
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
  const visits: PageVisit[] = [];
  /** Per step: the actor named by the test, the first to navigate or write, the first to send anything. */
  const named = new Map<number, string>();
  const acted = new Map<number, string>();
  const sent = new Map<number, string>();
  const screenshots: boolean = options.screenshots ?? true;
  const moments: HtmlMoments = options.html ?? "fails";
  const loaded = new Map<BrowserContext, Loaded>();
  let tagging: Promise<Tagging> | undefined;
  let shownContext: BrowserContext | undefined;
  let zero: number | undefined;
  /** When the shown actor's first page opened. A deferred video starts later than this. */
  let opened: number | undefined;
  let start: (() => Promise<void>) | undefined;
  let starting: Promise<void> | undefined;
  let last: number | undefined;
  let traceId: string = newTraceId();

  function seconds(): number {
    return zero === undefined ? 0 : Math.max(0, (Date.now() - zero) / 1000);
  }

  function shownPage(): Page | undefined {
    return shownContext
      ?.pages()
      .filter((each) => !each.isClosed())
      .at(-1);
  }

  function capturesHtml(kind: ProofEventKind): boolean {
    if (kind === "snapshot" || kind === "fail") return moments !== false;
    if (kind === "check") return moments === "checks" || moments === "all";
    return moments === "all";
  }

  async function capture(name: string, missing: string[]): Promise<string | undefined> {
    const page: Page | undefined = shownPage();
    if (!page) return undefined;
    try {
      const files: Loaded | undefined = loaded.get(page.context());
      const html: string = await capturePage(page, { mask: options.mask ?? [], missing, ...(files && { loaded: files }) });
      // Attached from a file: a body-only attachment has no path for the reporter to copy.
      const path: string = testInfo.outputPath(name);
      await writeFile(path, html);
      await testInfo.attach(name, { path, contentType: "text/html" });
      return name;
    } catch (error) {
      missing.push(`the page itself: ${firstLine(error instanceof Error ? error.message : String(error))}`);
      return undefined;
    }
  }

  async function shoot(name: string): Promise<string | undefined> {
    if (!screenshots) return undefined;
    const page: Page | undefined = shownPage();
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

  function startVideo(): Promise<void> {
    if (!start || !shownPage()) return Promise.resolve();
    starting ??= start().then(() => {
      zero = Date.now();
      // Hold the screen that just appeared before saying anything about it.
      last = zero;
    });
    return starting;
  }

  async function say(kind: ProofEventKind, text: string, severity?: Severity): Promise<void> {
    // A check is about what is on screen, so the video must be running by then.
    if (kind !== "step" && kind !== "hint") await startVideo();
    if (last !== undefined) await sleep(waitBeforeNext(Date.now() - last));
    last = Date.now();
    const event: ProofEvent = { at: seconds(), kind, text, takenAt: new Date(last).toISOString(), ...(severity !== undefined && { severity }) };
    const index: number = events.length;
    const shot: string | undefined = await shoot(shotName(index));
    const missing: string[] = [];
    const html: string | undefined = capturesHtml(kind) ? await capture(htmlName(index), missing) : undefined;
    events.push({
      ...event,
      ...(shot !== undefined && { shot }),
      ...(html !== undefined && { html }),
      ...(missing.length > 0 && { missing }),
    });
  }

  function currentStep(): number {
    return Math.max(0, traces.length - 1);
  }

  function seen(actor: string, strongly: boolean): void {
    if (traces.length === 0) return;
    const step: number = currentStep();
    if (strongly && !acted.has(step)) acted.set(step, actor);
    if (!sent.has(step)) sent.set(step, actor);
  }

  function follow(actor: string, page: Page): void {
    const redirected = new Map<string, string[]>();
    page.on("request", (request) => {
      let main = false;
      try {
        main = request.isNavigationRequest() && request.frame() === page.mainFrame();
      } catch {
        main = false;
      }
      if (!/^https?:/.test(request.url())) return;
      seen(actor, main || request.method() !== "GET");
      if (!main) return;
      const chain: string[] = [];
      for (let from = request.redirectedFrom(); from; from = from.redirectedFrom()) chain.unshift(from.url());
      if (chain.length > 0) redirected.set(request.url(), chain);
    });
    page.on("framenavigated", (frame) => {
      if (frame !== page.mainFrame() || !/^https?:/.test(frame.url())) return;
      const url: string = frame.url();
      const redirects: string[] | undefined = redirected.get(url);
      redirected.delete(url);
      const now: number = Date.now();
      visits.push({
        at: seconds(),
        takenAt: new Date(now).toISOString(),
        actor,
        url,
        step: currentStep(),
        ...(redirects && { redirects }),
      });
    });
  }

  async function watch(
    name: string,
    context: BrowserContext,
    watched: WatchOptions = {},
  ): Promise<void> {
    if (!actors.includes(name)) {
      actors.push(name);
      loaded.set(context, rememberLoaded(context));
      for (const page of context.pages()) follow(name, page);
      context.on("page", (page) => follow(name, page));
    }
    if (watched.shown) {
      shownContext = context;
      start = watched.start;
      const open = (): void => {
        opened ??= Date.now();
        if (!start) zero ??= opened;
      };
      if (context.pages().length > 0) open();
      else context.once("page", open);
    }
    const origin: string | undefined = options.origin;
    if (!origin) return;
    tagging ??= tagRequests(context.browser(), {
      origin,
      ...(options.alsoTag && { also: options.alsoTag }),
      traceparent: () => traceparentOf(traceId),
    });
    await tagging;
  }

  async function check(text: string, assertion: Promise<unknown>, checkOptions: CheckOptions = {}): Promise<void> {
    try {
      await assertion;
    } catch (error) {
      const message: string = error instanceof Error ? error.message : String(error);
      await say("fail", `${text}: ${firstLine(message)}`, checkOptions.severity);
      throw error;
    }
    await say("check", text, checkOptions.severity);
  }

  async function step(text: string, stepOptions: StepOptions = {}): Promise<void> {
    if (stepOptions.actor !== undefined) named.set(traces.length, stepOptions.actor);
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

  async function snapshot(text: string): Promise<void> {
    await say("snapshot", text);
  }

  async function hold(): Promise<void> {
    // No navigation and no check: the video still needs something to hold.
    if (start && zero === undefined) {
      await startVideo();
      await sleep(tailHold);
    }
    if (last !== undefined) await sleep(Math.max(0, tailHold - (Date.now() - last)));
  }

  /** Each step event with the actor who acted in it, carrying the last one forward. */
  function withActors(shown: string): ProofEvent[] {
    let step = -1;
    let actor: string = shown;
    return events.map((event) => {
      if (event.kind !== "step") return event;
      step += 1;
      actor = named.get(step) ?? acted.get(step) ?? sent.get(step) ?? actor;
      return { ...event, actor };
    });
  }

  async function finish(shown: string): Promise<ProofRecord> {
    const tagged: Tagging | undefined = await tagging;
    await tagged?.stop();
    const untagged: string[] = [...(tagged?.refused ?? [])].map(([address, why]) => `${address}: ${why}`);
    const record: ProofRecord = {
      shown,
      ...(options.scenario && { scenario: options.scenario }),
      events: withActors(shown),
      ...(zero !== undefined && { zeroAt: zero }),
      ...(opened !== undefined && { openedAt: opened }),
      ...(start && zero !== undefined && opened !== undefined && { loadSeconds: (zero - opened) / 1000 }),
      endedAt: Date.now(),
      actors: [...actors],
      traces: [...traces],
      lane: [...lane],
      visits: [...visits],
      ...(untagged.length > 0 && { untagged }),
    };
    await testInfo.attach(recordName, {
      body: JSON.stringify(record),
      contentType: "application/json",
    });
    return record;
  }

  return { proof: { step, hint, check, note, track, snapshot }, watch, startVideo, hold, finish };
}
