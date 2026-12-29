import { AsyncLocalStorage } from "node:async_hooks";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { plain, thingOf } from "./why.js";

/**
 * Sees every assertion and wait a test makes, so a check can tell whether it tested anything.
 *
 * Playwright offers no public way to ask this from inside a test: it keeps one step per assertion
 * or call and tells only the reporter, after the test. So this listens where the steps are added.
 * When a version no longer has that place, `sees` is false and a check trusts what it was handed.
 */

/** An assertion, or a wait for something named. */
export interface Tested {
  kind: "assertion" | "wait";
  /** What it looks for, in words: `“#plan” to have text "Pro"`. */
  what?: string;
  done: boolean;
  /** What it threw, or what a soft assertion kept to itself. */
  error?: unknown;
  /** Its error was handed to the check instead of thrown: see `refused`. */
  handed?: true;
  /** It compared something that is always there: an element itself, or a promise. */
  nothing?: string;
  /** The page it looks at, when it says so itself. */
  page?: Page;
  /** The element it looks at, when it was written with this tool's `expect`. */
  element?: Locator;
  /** Someone holds its promise as `following` gave it, so a check that is handed it knows. */
  followed?: true;
  /** That promise was waited for outside a check, perhaps as part of another one. */
  waited?: true;
}

/** What belongs to one check. */
export interface Claim {
  /** Begun while the check's assertion was being written or run. All of it must finish and hold. */
  own: Tested[];
  /** Something that tests nothing was begun: a click, a page load, a pause. */
  acted: boolean;
  /** The pages it looked at, in order. */
  pages: Page[];
  /** It looked at a page this tool doesn't follow. */
  strange?: true;
  /** Its arguments are being worked out: the check itself has not been called yet. */
  open?: true;
}

/** Each promise `following` gave out, and what it answers for. */
const answers = new WeakMap<object, Tested>();
/** What begins while something is being called, for `following`. */
let beginning: Tested[] | undefined;
/** The claims of the test that is running, for what is called without knowing which one that is. */
let current: AsyncLocalStorage<Claim | undefined> | undefined;

/** The assertion or wait this promise is of, if it is one. */
export function answerFor(promise: unknown): Tested | undefined {
  return typeof promise === "object" && promise !== null ? answers.get(promise) : undefined;
}

/** Calls an assertion or a wait, and remembers which one the promise it gives is of. */
export function following<T>(work: () => T, about: { page?: unknown; element?: unknown; nothing?: string } = {}): T {
  const before = beginning;
  const mine: Tested[] = [];
  beginning = mine;
  let given: T;
  try {
    given = work();
  } finally {
    beginning = before;
    if (mine[0] && about.nothing) mine[0].nothing = about.nothing;
    if (mine[0] && about.page) mine[0].page = about.page as Page;
    if (mine[0] && about.element) mine[0].element = about.element as Locator;
  }
  const [tested] = mine;
  if (!tested || !(given instanceof Promise)) return given;
  tested.followed = true;
  const followed: T & object = new Proxy(given, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== "function") return value;
      if (key !== "then" && key !== "catch" && key !== "finally") return value.bind(target);
      return (...args: unknown[]): unknown => {
        const claim: Claim | undefined = current?.getStore();
        if (!claim) tested.waited = true;
        else if (!claim.own.includes(tested)) claim.own.push(tested);
        return Reflect.apply(value, target, args);
      };
    },
  });
  answers.set(followed, tested);
  return followed;
}

/**
 * An assertion that failed at once. While a check's argument is being worked out its error goes to the
 * check, as a promise that breaks; anywhere else it is thrown as usual.
 */
export function refused(error: unknown): Promise<never> {
  const claim: Claim | undefined = current?.getStore();
  if (!claim?.open) throw error;
  const tested: Tested | undefined = claim.own.filter((each) => each.error !== undefined).at(-1);
  if (tested) tested.handed = true;
  const broken: Promise<never> = Promise.reject(error);
  broken.catch(() => undefined);
  return broken;
}

/** Says that the comparison that is running now compares something that is always there. */
export function comparedNothing(what: string): void {
  const tested: Tested | undefined = current?.getStore()?.own.at(-1);
  if (tested && !tested.done) tested.nothing ??= what;
}

/** One of Playwright's own steps, as far as this looks. */
interface Step {
  complete: (result: Ended) => void;
}

interface Ended {
  error?: unknown;
  softError?: unknown;
  /** What it would say about what it compared. */
  message?: unknown;
}

/** What a comparison that ended says it was given, when that is always there. */
function nothingIn(result: Ended | undefined): string | undefined {
  if (typeof result?.message !== "function") return undefined;
  let text = "";
  try {
    text = plain(String((result.message as () => string)()));
  } catch {
    return undefined;
  }
  const given: string | undefined = /^Received(?: \w+)?:\s+(?:not )?(.+)$/m.exec(text)?.[1];
  if (given === undefined) return undefined;
  if (/^Promise \{\}/.test(given)) return "a promise, not the value it gives";
  return /^(Locator \{|locator\(|getBy[A-Z])/.test(given) ? "the element itself, not anything it shows" : undefined;
}

interface StepData {
  category: string;
  title: string;
  params?: Record<string, unknown>;
}

interface Inside {
  _addStep?: (data: StepData, parent?: unknown) => Step & { steps?: unknown[] };
}

interface Running {
  step: Step & { steps?: unknown[] };
  data: StepData;
  tested?: Tested;
  /** Inside an assertion (a try of `toPass` or `expect.poll`): that one answers for it. */
  within: boolean;
  claim: Claim | undefined;
}

/** Waiting for a page to load, or for time to pass, tests nothing. */
function isNamedWait(title: string): boolean {
  return title.startsWith("Wait for") && !/^Wait for (timeout|load state|event "(load|domcontentloaded)")/.test(title);
}

export function emptyClaim(): Claim {
  return { own: [], acted: false, pages: [] };
}

function shortly(value: unknown): string {
  let text: string | undefined;
  try {
    text = value instanceof RegExp ? String(value) : JSON.stringify(value);
  } catch {
    text = undefined;
  }
  return text === undefined ? "a value" : text.length > 60 ? `${text.slice(0, 59)}…` : text;
}

function isPlain(value: unknown): value is object {
  return typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
}

/** `Expect "toHaveText"` on `locator('#plan')` → `“#plan” to have text "Pro"`. */
function wordsOf({ category, title, params }: StepData): string {
  // Older versions of Playwright write the locator behind the matcher's name.
  // A message of the test's own takes the place of the matcher's name.
  if (category === "expect" && !/^Expect "/.test(title)) return title;
  const locator: unknown = params?.locator ?? /^Expect "[^"]+" (.+)$/.exec(title)?.[1];
  const target: string | undefined = typeof locator === "string" ? thingOf(locator) : undefined;
  if (category !== "expect") return `${title.charAt(0).toLowerCase()}${title.slice(1)}${target ? ` ${target}` : ""}`;
  const matcher: string = /"(?:poll |soft )*([^"]+)"/.exec(title)?.[1] ?? title;
  const words: string = matcher.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`).replace("to have uRL", "to have address").replace("uRL", "address").replace("jSProperty", "property").replace("cSS", "style").replace("jSON", "JSON");
  const expected: unknown = params?.expected;
  // An assertion with nothing to compare has only its options here.
  const compared: boolean = expected !== undefined && !(isPlain(expected) && Object.keys(expected).every((key) => key === "timeout"));
  return `${target ?? (/^to have (title|address)/.test(words) ? "the page" : "a value")} ${words}${compared ? ` ${shortly(expected)}` : ""}`;
}

export class StepWatch {
  /** False when this Playwright version doesn't show its steps. */
  readonly sees: boolean;
  private readonly claims = new AsyncLocalStorage<Claim | undefined>();
  private readonly running = new Set<Running>();
  private readonly begun = new Set<Tested>();
  private lastWait: Tested | undefined;
  private readonly opened: Claim[] = [];

  /** `softFailure` is told of a soft assertion that failed outside every check. */
  constructor(testInfo: TestInfo, private readonly softFailure: (error: unknown) => void = () => undefined) {
    current = this.claims;
    const info = testInfo as unknown as Inside;
    const add = info._addStep;
    this.sees = typeof add === "function";
    if (!add) return;
    info._addStep = (data, parent) => {
      const step = add.call(testInfo, data, parent);
      this.stepBegan(data, step);
      return step;
    };
  }

  private stepBegan(data: StepData, step: Running["step"]): void {
    const around: Running | undefined = [...this.running].find((each) => each.step.steps?.includes(step));
    const claim: Claim | undefined = this.claims.getStore();
    // A check inside a retried function answers for what it tests itself.
    const within: boolean = around !== undefined && around.claim === claim && (around.within || around.tested?.kind === "assertion");
    const kind: Tested["kind"] | undefined = data.category === "expect" ? "assertion" : isNamedWait(data.title) ? "wait" : undefined;
    const tested: Tested | undefined = kind && !within ? this.begin(kind, wordsOf(data)) : undefined;
    if (!kind && data.category === "pw:api" && claim) claim.acted = true;
    const each: Running = { step, data, within, claim, ...(tested && { tested }) };
    this.running.add(each);

    const complete = step.complete;
    step.complete = (result) => {
      this.running.delete(each);
      const error: unknown = result?.error ?? result?.softError;
      if (tested && data.category === "expect" && !tested.nothing && !data.params?.locator) {
        const nothing: string | undefined = nothingIn(result);
        if (nothing) tested.nothing = nothing;
      }
      if (tested) this.end(tested, error);
      if (tested && !claim && error && result?.softError) this.softFailure(error);
      complete.call(step, result);
    };
  }

  /** Counts something as testing, for what Playwright has no step for. Call `end` when it is over. */
  begin(kind: Tested["kind"], what?: string): Tested {
    const tested: Tested = { kind, done: false, ...(what !== undefined && { what }) };
    this.claims.getStore()?.own.push(tested);
    this.begun.add(tested);
    beginning?.push(tested);
    return tested;
  }

  end(tested: Tested, error?: unknown): void {
    tested.done = true;
    if (error !== undefined && error !== null) tested.error = error;
    this.begun.delete(tested);
    if (tested.kind === "wait") this.lastWait = tested;
  }

  /** Counts `work` as a wait for something named. */
  async wait<T>(what: string, work: () => Promise<T>): Promise<T> {
    const tested: Tested = this.begin("wait", what);
    try {
      const value: T = await work();
      this.end(tested);
      return value;
    } catch (error) {
      this.end(tested, error);
      throw error;
    }
  }

  /**
   * Everything begun from here on belongs to the returned claim, until `close`. A check opens it
   * before its arguments are worked out, so an assertion written as an argument is counted too.
   */
  open(): { claim: Claim; close: () => void } {
    const before: Claim | undefined = this.claims.getStore();
    const claim: Claim = { ...emptyClaim(), open: true };
    this.opened.push(claim);
    this.claims.enterWith(claim);
    return {
      claim,
      close: () => {
        delete claim.open;
        this.claims.enterWith(before);
      },
    };
  }

  /** The check that is being written or run where this is called from. */
  now(): Claim | undefined {
    return this.claims.getStore();
  }

  /** What broke while a check's arguments were worked out, so the check itself was never called. */
  neverCalled(): unknown {
    return this.opened.filter((claim) => claim.open).flatMap((claim) => claim.own.flatMap((each) => each.error ?? []))[0];
  }

  within<T>(claim: Claim, work: () => T): T {
    return this.claims.run(claim, work);
  }

  /**
   * What was already running when a check was handed a promise nobody knows: possibly that promise, or
   * part of it. One whose own promise is known, and was never waited for, can't be.
   */
  alreadyRunning(claim: Claim): Tested[] {
    return [...this.begun].filter((each) => !claim.own.includes(each) && (!each.followed || each.waited));
  }

  /** What the test was in the middle of, in words: "click the button “Save”". */
  doing(): string | undefined {
    const now: Running | undefined = [...this.running].filter((each) => !each.within && (each.data.category === "expect" || each.data.category === "pw:api")).at(-1);
    if (!now) return undefined;
    const { category, title, params } = now.data;
    const target: string = typeof params?.locator === "string" ? ` ${thingOf(params.locator)}` : "";
    if (category === "expect") return `checking${target || " something"}`;
    const verb: string = title.charAt(0).toLowerCase() + title.slice(1);
    return verb.startsWith("wait for") ? `waiting for${target || verb.slice("wait for".length)}` : `trying to ${verb}${target}`;
  }

  /** The last wait that ended, for a check handed the answer of a wait begun before it. */
  waitBefore(claim: Claim): Tested | undefined {
    return this.lastWait && !claim.own.includes(this.lastWait) ? this.lastWait : undefined;
  }
}
