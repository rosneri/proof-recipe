import { AsyncLocalStorage } from "node:async_hooks";
import type { Page, TestInfo } from "@playwright/test";
import { thingOf } from "./why.js";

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
}

/** What belongs to one check. */
export interface Claim {
  /** Begun while the check's assertion was being written or run. All of it must finish and hold. */
  own: Tested[];
  /** Something that tests nothing was begun: a click, a page load, a pause. */
  acted: boolean;
  /** The pages it looked at, in order. */
  pages: Page[];
}

/** One of Playwright's own steps, as far as this looks. */
interface Step {
  complete: (result: { error?: unknown; softError?: unknown }) => void;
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

/** `Expect "toHaveText"` on `locator('#plan')` → `“#plan” to have text "Pro"`. */
function wordsOf({ category, title, params }: StepData): string {
  // Older versions of Playwright write the locator behind the matcher's name.
  const locator: unknown = params?.locator ?? /^Expect "[^"]+" (.+)$/.exec(title)?.[1];
  const target: string | undefined = typeof locator === "string" ? thingOf(locator) : undefined;
  if (category !== "expect") return `${title.charAt(0).toLowerCase()}${title.slice(1)}${target ? ` ${target}` : ""}`;
  const matcher: string = /"(?:poll |soft )*([^"]+)"/.exec(title)?.[1] ?? title;
  const words: string = matcher.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`).replace("to have uRL", "to have address").replace("uRL", "address");
  const expected: unknown = params?.expected;
  // An assertion with nothing to compare has only its options here.
  const compared: boolean = expected !== undefined && !(typeof expected === "object" && expected !== null && Object.keys(expected).every((key) => key === "timeout"));
  return `${target ?? "a value"} ${words}${compared ? ` ${shortly(expected)}` : ""}`;
}

export class StepWatch {
  /** False when this Playwright version doesn't show its steps. */
  readonly sees: boolean;
  private readonly claims = new AsyncLocalStorage<Claim | undefined>();
  private readonly running = new Set<Running>();
  private readonly begun = new Set<Tested>();
  private lastWait: Tested | undefined;

  /** `softFailure` is told of a soft assertion that failed outside every check. */
  constructor(testInfo: TestInfo, private readonly softFailure: (error: unknown) => void = () => undefined) {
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
    const within: boolean = around !== undefined && (around.within || around.tested?.kind === "assertion");
    const claim: Claim | undefined = this.claims.getStore();
    const kind: Tested["kind"] | undefined = data.category === "expect" ? "assertion" : isNamedWait(data.title) ? "wait" : undefined;
    const tested: Tested | undefined = kind && !within ? this.begin(kind, wordsOf(data)) : undefined;
    if (!kind && data.category === "pw:api" && claim) claim.acted = true;
    const each: Running = { step, data, within, ...(tested && { tested }) };
    this.running.add(each);

    const complete = step.complete;
    step.complete = (result) => {
      this.running.delete(each);
      const error: unknown = result?.error ?? result?.softError;
      if (tested) this.end(tested, error);
      if (tested && !claim && error && /^Expect "(poll )?soft /.test(data.title)) this.softFailure(error);
      complete.call(step, result);
    };
  }

  /** Counts something as testing, for what Playwright has no step for. Call `end` when it is over. */
  begin(kind: Tested["kind"], what?: string): Tested {
    const tested: Tested = { kind, done: false, ...(what !== undefined && { what }) };
    this.claims.getStore()?.own.push(tested);
    this.begun.add(tested);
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
    const claim: Claim = emptyClaim();
    this.claims.enterWith(claim);
    return { claim, close: () => this.claims.enterWith(before) };
  }

  /** The check that is being written or run where this is called from. */
  now(): Claim | undefined {
    return this.claims.getStore();
  }

  within<T>(claim: Claim, work: () => T): T {
    return this.claims.run(claim, work);
  }

  /** What was already running when a check was handed its promise: possibly that promise. */
  alreadyRunning(claim: Claim): Tested[] {
    return [...this.begun].filter((each) => !claim.own.includes(each));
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
