import type { BrowserContext, Page, TestInfo } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { firstLine, judged, UnclearCheck, type Assertion } from "./assertion.js";
import { tailHold, waitBeforeNext } from "./hold.js";
import { capturePage } from "./capture.js";
import { rememberLoaded, type Loaded } from "./loaded.js";
import { nothingChecked, withoutRetries } from "./result.js";
import { Problems } from "./problems.js";
import { htmlName, shotName } from "./shots.js";
import { errorAt, placeOf, Spoken } from "./spoken.js";
import { tagRequests, type Tagging } from "./tag.js";
import { StepWatch, type Claim } from "./watch.js";
import { plain, whyOf } from "./why.js";
import type {
  PageVisit,
  ProofEvent,
  ProofEventKind,
  ProofRecord,
  Scenario,
  Severity,
  StepTrace,
  TrailRow,
  Why,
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
   * Work can be written inside it: `await proof.step("Save", async () => { … })` runs it and gives
   * back what it gives back.
   */
  step(text: string, options?: StepOptions): Promise<void>;
  step<T>(text: string, work: () => Promise<T> | T, options?: StepOptions): Promise<T>;
  /** Context for the viewer (who is signed in, why we wait). */
  hint(text: string): Promise<void>;
  /**
   * Passes only when something was tested and all of it held: assertions, waits for something named,
   * or a value that is `true`. Give it the assertion itself, or a function that makes several:
   *
   *     await proof.check("The plan is Pro", expect(page.locator("#plan")).toHaveText("Pro"));
   *     await proof.check("Both saved", async () => { expect(a).toBe(1); expect(b).toBe(2); });
   *
   * One that breaks, or tests nothing, fails the proof at that line.
   */
  check(text: string, assertion: Assertion, options?: CheckOptions): Promise<void>;
  /** Says what this proof does not show. Listed next to its result. */
  notCovered(...what: string[]): void;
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
  /**
   * Call it when the test's body is over and before its browser closes. Marks what broke it on the
   * timeline, and gives back an error the test must still fail with: a forgotten `await`, a failed
   * check the flow caught, or a proof that checks nothing. Throw it once everything is closed.
   */
  settle(): Promise<Error | undefined>;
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

/** How long a call nobody waited for is given to end before it is reported. */
const forgottenWait = 10_000;

const howToCheck = `${nothingChecked} Say what should be true at the end:
    await proof.check("The plan is Pro", expect(page.getByText("Pro")).toBeVisible());`;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String((error as { message?: unknown } | null)?.message ?? error);
}

function isLimit(message: string = ""): boolean {
  return /^(Error: )?Test timeout of/.test(plain(message));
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
  const notCovered: string[] = [];
  const calls: { spoken: Spoken<unknown>; place: Error; name: string }[] = [];
  /** The errors already on the timeline, as Playwright will report them at the end. */
  const told: string[] = [];
  const problems = new Problems(() => ({ at: seconds(), step: currentStep() }));
  const steps = new StepWatch(testInfo, (error) => void broke(error));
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
      missing.push(`the page itself: ${firstLine(error)}`);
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

  let queue: Promise<unknown> = Promise.resolve();
  /** One thing is said at a time, so a call nobody waited for can't get in the middle of another. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const turn: Promise<T> = queue.then(work);
    queue = turn.catch(() => undefined);
    return turn;
  }

  /** Hands the test a promise that is reported if the test never waits for it. */
  function spoken<T>(name: string, place: Error, work: () => Promise<T>): Promise<T> {
    const made = new Spoken<T>((resolve) => resolve(work()));
    // Reported at the end instead of crashing the worker, when nobody listens.
    Promise.prototype.then.call(made, undefined, () => undefined);
    calls.push({ spoken: made, place, name });
    return made;
  }

  async function say(kind: ProofEventKind, text: string, more: Pick<ProofEvent, "severity" | "why" | "outside"> = {}): Promise<void> {
    // A check is about what is on screen, so the video must be running by then.
    // When it can't start, what broke must still be told.
    if (kind !== "step" && kind !== "hint") await (more.outside ? startVideo().catch(() => undefined) : startVideo());
    // What broke is marked when it broke. Everything else waits until the last thing could be read.
    if (last !== undefined && !more.outside) await sleep(waitBeforeNext(Date.now() - last));
    last = Date.now();
    const event: ProofEvent = { at: seconds(), kind, text, takenAt: new Date(last).toISOString(), ...more };
    const index: number = events.length;
    // A page that crashed or closed can't be pictured any more: the last picture before it is shown.
    const shot: string | undefined = (await shoot(shotName(index))) ?? (kind === "fail" ? events.filter((each) => each.shot).at(-1)?.shot : undefined);
    const missing: string[] = [];
    const html: string | undefined = capturesHtml(kind) ? await capture(htmlName(index), missing) : undefined;
    events.push({
      ...event,
      ...(shot !== undefined && { shot }),
      ...(html !== undefined && { html }),
      ...(missing.length > 0 && { missing }),
    });
  }

  function remember(error: unknown): void {
    told.push(plain(messageOf(error)));
  }

  /** Something broke outside every check. */
  function broke(error: unknown): Promise<void> {
    remember(error);
    const why: Why = whyOf(error);
    const doing: string | undefined = isLimit(messageOf(error)) ? steps.doing() : undefined;
    if (doing) why.sentence = why.sentence.replace(/\.$/, ` while ${doing}.`);
    else if (problems.crashed && !/^Error: expect|^expect/.test(why.full)) why.sentence = "The page crashed.";
    return inTurn(() => say("fail", why.sentence, { why, outside: true }));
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
    problems.follow(actor, page);
    const waitForURL: Page["waitForURL"] = page.waitForURL.bind(page);
    page.waitForURL = (url, urlOptions) => steps.wait(() => waitForURL(url, urlOptions));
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

  async function checked(text: string, claim: Claim, place: Error, assertion: Assertion, { severity }: CheckOptions): Promise<void> {
    const more = severity === undefined ? {} : { severity };
    let failure: { error: unknown; soft: boolean } | undefined;
    try {
      const { soft } = await judged(steps, claim, assertion);
      if (soft !== undefined) failure = { error: soft, soft: true };
    } catch (error) {
      const named = error instanceof UnclearCheck ? errorAt(place, new Error(`${error.message}\n\nThe check: "${text}"`)) : error;
      failure = { error: named, soft: false };
    }
    if (!failure) return inTurn(() => say("check", text, more));
    const { error, soft } = failure;
    remember(error);
    await inTurn(() => say("fail", text, { ...more, why: whyOf(error) }));
    if (!soft) throw error;
  }

  /** `proof.check`. Reading it opens a claim, so that assertions written as its argument count as its own. */
  function checker(): Proof["check"] {
    const { claim, close } = steps.open();
    let used = false;
    const check: Proof["check"] = (text, assertion, checkOptions = {}) => {
      if (!used) close();
      // `check` kept in a variable and called again: what it was given is all there is to go by.
      const mine: Claim = used ? { own: [], acted: false } : claim;
      used = true;
      // A check written inside another check is something the outer one tests.
      const inside = steps.begin("assertion");
      const place: Error = placeOf(check);
      return spoken(`proof.check(${JSON.stringify(text)})`, place, async () => {
        try {
          await checked(text, mine, place, assertion, checkOptions);
          steps.end(inside);
        } catch (error) {
          steps.end(inside, error);
          throw error;
        }
      });
    };
    return check;
  }

  function step(text: string, options?: StepOptions): Promise<void>;
  function step<T>(text: string, work: () => Promise<T> | T, options?: StepOptions): Promise<T>;
  function step<T>(text: string, first?: StepOptions | (() => Promise<T> | T), second?: StepOptions): Promise<T | void> {
    const work: (() => Promise<T> | T) | undefined = typeof first === "function" ? first : undefined;
    const actor: string | undefined = (typeof first === "function" ? second : first)?.actor;
    return spoken(`proof.step(${JSON.stringify(text)})`, placeOf(step), async () => {
      await inTurn(async () => {
        if (actor !== undefined) named.set(traces.length, actor);
        await say("step", text);
        traceId = newTraceId();
        traces.push({ step: traces.length, traceId });
      });
      return work?.();
    });
  }

  function hint(text: string): Promise<void> {
    return spoken(`proof.hint(${JSON.stringify(text)})`, placeOf(hint), () => inTurn(() => say("hint", text)));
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
      noted(
        {
          ...base,
          outcome: "failed",
          milliseconds: Date.now() - started,
          detail: { ...trackOptions.detail, error: firstLine(error) },
        },
        started,
      );
      throw error;
    }
  }

  function snapshot(text: string): Promise<void> {
    return spoken(`proof.snapshot(${JSON.stringify(text)})`, placeOf(snapshot), () => inTurn(() => say("snapshot", text)));
  }

  /** The calls nobody waited for, each as an error at its line. */
  async function forgotten(): Promise<Error[]> {
    const missed = calls.filter((each) => !each.spoken.heard);
    const settled = Promise.allSettled(missed.map((each) => Promise.prototype.then.call(each.spoken)));
    await Promise.race([settled, sleep(forgottenWait, undefined, { ref: false })]);
    return missed.map(({ place, name }) => errorAt(place, new Error(`An "await" is missing before ${name}. The flow went on without it, so its place in the recording is not certain.`)));
  }

  /** Puts what broke the test outside a check on the timeline, and what would be missed otherwise. */
  async function settle(): Promise<Error | undefined> {
    if (testInfo.status === "skipped") return undefined;
    const missed: Error[] = await forgotten();
    const thrown = testInfo.errors.filter((each) => !told.some((message) => plain(each.message ?? each.value ?? "").includes(message)));
    const [main] = thrown;
    if (main) await broke(new Error(main.message ?? main.value ?? "It failed without a message."));
    for (const each of missed) await broke(each);
    if (missed.length > 0) return missed[0];
    if (testInfo.errors.length > 0) return undefined;
    const failed: ProofEvent | undefined = withoutRetries(events).find((event) => event.kind === "fail");
    // The flow caught it and went on, but a check that did not hold is never a proof.
    if (failed) return new Error(`A check did not hold: "${failed.text}"\n${failed.why?.full ?? ""}`);
    if (!events.some((event) => event.kind === "check")) return new Error(howToCheck);
    return undefined;
  }

  function sayNotCovered(...what: string[]): void {
    notCovered.push(...what);
  }

  async function hold(): Promise<void> {
    // No navigation and no check: the video still needs something to hold.
    if (start && zero === undefined) {
      await startVideo().catch(() => undefined);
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
      ...(notCovered.length > 0 && { notCovered: [...notCovered] }),
      ...(problems.list.length > 0 && { problems: problems.list.map((each) => ({ ...each })) }),
    };
    await testInfo.attach(recordName, {
      body: JSON.stringify(record),
      contentType: "application/json",
    });
    return record;
  }

  const proof: Proof = {
    step,
    hint,
    get check() {
      return checker();
    },
    note,
    track,
    snapshot,
    notCovered: sayNotCovered,
  };
  return { proof, watch, startVideo, settle, hold, finish };
}
