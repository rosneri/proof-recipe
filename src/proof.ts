import {
  test as base,
  type Browser,
  type BrowserContext,
  type Page,
  type PlaywrightTestArgs,
  type PlaywrightTestOptions,
  type PlaywrightWorkerArgs,
  type PlaywrightWorkerOptions,
  type TestDetails,
  type TestDetailsAnnotation,
  type TestInfo,
} from "@playwright/test";
import { dirname, join } from "node:path";
import { calledAt, callerOf } from "./at-caller.js";
import { drawing } from "./drawn.js";
import { hasTrail, narrator, type HtmlMoments, type Narrator, type Proof } from "./narrator.js";
import { namesSecret } from "./address.js";
import { fromEnvironment } from "./hidden.js";
import { Masks, type Mask } from "./masking.js";
import { choicesOf, descriptionOf, misspeltField, paramsOf, secretsOf, titleFieldOf, titleOf } from "./scenarios.js";
import { almost, checkSettings } from "./settings.js";
import { SignedIn, type SignIn } from "./sign-in.js";
import { variationMark, variationSays, variationTitle } from "./tests.js";
import type { Scenario } from "./types.js";

export { expect } from "./expect.js";

export type { SignIn } from "./sign-in.js";
export type { Mask } from "./masking.js";

export { recordName, type Proof, type StepOptions, type TrackOptions } from "./narrator.js";

export interface Actors {
  /** Opens a recorded browser context for this actor (signed in if `signedIn` names a state for it). */
  open(name: string): Promise<Page>;
}

export interface RecordingSize {
  width: number;
  height: number;
}

export type VideoFrom = "loaded" | "opened";

/** Films a page from the moment its first load has drawn, or has failed, so the video shows which. */
function filmFromFirstLoad(page: Page, told: Narrator): void {
  const load = drawing(page);
  const { goto, setContent } = page;
  async function first<T>(work: () => Promise<T>): Promise<T> {
    page.goto = goto;
    page.setContent = setContent;
    try {
      const result: T = await work();
      told.loadedIn(await load.ready());
      return result;
    } finally {
      await told.startVideo(page);
    }
  }
  page.goto = (url, options) => first(() => goto.call(page, url, options));
  page.setContent = (html, options) => first(() => setContent.call(page, html, options));
}

/** The actor behind Playwright's own `page`, for a flow that asks for that instead of `actors`. */
const onlyActor = "user";

export interface ProofOptions {
  /** The actor the video begins with, until someone else acts. Defaults to the first one opened. */
  shown: string | undefined;
  /** Video size; set it equal to the viewport for a sharp recording. */
  recordingSize: RecordingSize | undefined;
  /**
   * Who starts signed in: for each actor's name, how they sign in, or the path of a Playwright
   * storage state that a setup of your own saved.
   */
  signedIn: Record<string, string | SignIn>;
  /**
   * Where an actor's video begins: "loaded" (the default) once their first page has loaded, so
   * sign-in setup and the first load are left out; "opened" when the page opens, for a proof about
   * what happens during that load.
   */
  videoFrom: VideoFrom;
  /**
   * Tag the app's own requests with a W3C traceparent, one trace per step, so the server lane can
   * match them. Left out, they are tagged only when the run has a trail to read.
   */
  stampTraces: boolean | undefined;
  /**
   * Other addresses to tag, such as an API on its own host: `["https://api.example.com"]`. Each
   * must accept the `traceparent` header from your pages; one that doesn't is left alone.
   */
  stampAlso: string[];
  /** Also capture the page as HTML at these moments, besides proof.snapshot. Default: "fails". */
  htmlMoments: HtmlMoments;
  /**
   * What must not be seen, in the recording, the pictures, the saved pages and every text:
   * `[".recovery-code", { selector: "#balance", name: "balance" }, { value: key, name: "API key" }]`.
   * What is typed into a password field is always hidden.
   */
  mask: Mask[];
  /** The old name of `mask`. What it lists is hidden everywhere now, not only in saved pages. */
  htmlMask: Mask[];
  /** Parameters whose values may be shown in addresses, such as `["id"]`. All others are left out. */
  safeParams: string[];
  /** Which variation of a claim this test is. `variations()` sets it; `value` becomes `variant`. */
  scenario: ScenarioOption | undefined;
}

export interface ScenarioOption extends Scenario {
  /** The variation's own value from the table, handed to the test as `variant`. */
  value?: unknown;
}

interface Opened {
  name: string;
  context: BrowserContext;
  /** Undefined until its page is opened, for a flow that asked only for Playwright's `context`. */
  page?: Promise<Page>;
}

interface Session {
  proof: Proof;
  actors: Actors;
  /** What Playwright's own `context` and `page` are in a proof: one actor's, filmed like any other. */
  context(): Promise<BrowserContext>;
  finish(): Promise<void>;
}

/** How long an action may take when the config sets no `actionTimeout` of its own. */
const actionLimit = 10_000;

interface Limits {
  actionTimeout: number | undefined;
  navigationTimeout: number | undefined;
}

function sessionOf(
  browser: Browser,
  baseURL: string | undefined,
  options: ProofOptions,
  limits: Limits,
  testInfo: TestInfo,
): Session {
  checkSettings({ ...options });
  const opened = new Map<string, Promise<Opened>>();
  const origin: string | undefined =
    (options.stampTraces ?? process.env[hasTrail] === "1") && baseURL
      ? new URL(baseURL).origin
      : undefined;
  const scenario: Scenario | undefined = options.scenario && {
    group: options.scenario.group,
    name: options.scenario.name,
    ...(options.scenario.groupDescription && { groupDescription: options.scenario.groupDescription }),
    ...(options.scenario.title && { title: options.scenario.title }),
    ...(options.scenario.description && { description: options.scenario.description }),
    ...(options.scenario.params && { params: options.scenario.params }),
  };
  const told: Narrator = narrator(testInfo, {
    ...(origin && { origin, alsoTag: options.stampAlso }),
    ...(scenario && { scenario }),
    html: options.htmlMoments,
    mask: [options.mask, options.htmlMask].flatMap((each) => (Array.isArray(each) ? each : [each].filter((one) => new Masks(one as never)))),
    secrets: [...secretsOf(options.scenario?.value), ...fromEnvironment(namesSecret)],
    safeParams: options.safeParams,
    people: Object.keys(options.signedIn),
    ...(baseURL !== undefined && baseURL !== testInfo.project.use.baseURL && { address: baseURL }),
  });
  const home: string = testInfo.config.configFile ? dirname(testInfo.config.configFile) : process.cwd();
  const signIns = new SignedIn(browser, { baseURL, folder: join(home, ".auth") }, options.signedIn, told.guard, told.passwordsIn, told.signInFailed);
  told.hear(browser);
  let asked = false;
  let shown: string | undefined = options.shown;

  async function begin(name: string): Promise<Opened> {
    const state = await signIns.stateOf(name);

    // Playwright fills in everything the config's `use` says about a context.
    const context: BrowserContext = await browser.newContext(state === undefined ? {} : { storageState: state });
    if (state !== undefined) told.signedIn(name, signIns.passwordOf(name));

    // A button that never comes should not use up the whole test. Loading a page may take longer.
    if (!limits.actionTimeout) {
      context.setDefaultTimeout(actionLimit);
      context.setDefaultNavigationTimeout(limits.navigationTimeout ?? 0);
    }
    context.once("page", (page) => {
      signIns.watchFirstLoad(name, page, told.startOver);
      if (options.videoFrom === "loaded") filmFromFirstLoad(page, told);
    });
    await told.watch(name, context, {
      shown: name === shown,
      film: { ...(options.recordingSize && { size: options.recordingSize }), late: options.videoFrom === "loaded" },
    });
    return { name, context };
  }

  function actor(name: string): Promise<Opened> {
    shown ??= name;
    let one: Promise<Opened> | undefined = opened.get(name);
    if (!one) {
      one = begin(name);
      opened.set(name, one);
    }
    return one;
  }

  async function open(name: string): Promise<Page> {
    if (typeof name !== "string" || name.trim() === "") throw new Error('actors.open takes a name for the person, such as actors.open("ada").');
    const meant: string | undefined = almost(name, Object.keys(options.signedIn));
    if (meant !== undefined) throw new Error(`Nobody in signedIn is called "${name}". Did you mean "${meant}"?`);
    const one: Opened = await actor(name);
    one.page ??= one.context.newPage();
    return one.page;
  }

  /** Whether the test is written with `proof`, also when it broke before it got one. */
  function isProof(): boolean {
    if (asked) return true;
    const body: unknown = (testInfo as unknown as { fn?: unknown; _test?: { fn?: unknown } }).fn;
    return testInfo.errors.length > 0 && /^[^)]*\bproof\b/.test(String(body));
  }

  async function finish(): Promise<void> {
    if (!isProof()) {
      for (const each of await Promise.allSettled(opened.values())) if (each.status === "fulfilled") await each.value.context.close().catch(() => undefined);
      return told.drop();
    }
    const failure: Error | undefined = await told.settle();
    if ((failure || testInfo.errors.length > 0) && testInfo.expectedStatus === "passed") for (const { name, minutes } of signIns.forget()) told.signInWasOld(name, minutes);
    await told.hold();
    const all: PromiseSettledResult<Opened>[] = await Promise.allSettled(opened.values());
    for (const each of all) if (each.status === "fulfilled") await each.value.context.close().catch(() => undefined);
    await told.finish(shown ?? "none");
    if (failure) throw failure;
    if (options.shown !== undefined && opened.size > 0 && !opened.has(options.shown)) {
      throw new Error(`The flow never opened "${options.shown}", whom shown names. It opened ${[...opened.keys()].map((each) => `"${each}"`).join(", ")}.`);
    }
  }

  return { get proof() { asked = true; return told.proof; }, actors: { open }, context: async () => (await actor(onlyActor)).context, finish };
}

interface Fixtures {
  session: Session;
  proof: Proof;
  actors: Actors;
  /** The current variation's value from the `variations()` table (undefined outside one). */
  variant: unknown;
}

/** A list as Playwright takes one that may not be taken apart: with its options after it. */
function theLongWay(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  const isWritten: boolean = value.length === 2 && Array.isArray(value[0]) && typeof value[1] === "object" && value[1] !== null && "option" in value[1];
  return isWritten ? value : [value, { option: true }];
}

/**
 * Playwright reads a list whose second entry is an object as a value with its options, and would drop
 * every mask but the first. So the lists of these options are given to it the long way.
 */
function withLists<T extends { use: (options: never) => void; extend: (...more: never[]) => unknown }>(original: T): T {
  const { use, extend } = original;
  const written = (options: unknown): never => (typeof options !== "object" || options === null ? options : Object.fromEntries(Object.entries(options).map(([name, value]) => [name, name === "mask" || name === "htmlMask" ? theLongWay(value) : value]))) as never;
  original.use = (options) => {
    // A mask with its name misspelt would hide nothing, and nobody would hear of it.
    if (typeof options === "object" && options !== null) checkSettings(Object.fromEntries(Object.entries(options).filter(([, value]) => !Array.isArray(value) && typeof value !== "function")), Object.keys(options));
    use(written(options));
  };
  original.extend = (...more) => withLists(extend(...more.map(written)) as T);
  return original;
}

export const test = withLists(base.extend<ProofOptions & Fixtures>({
  shown: [undefined, { option: true }],
  recordingSize: [undefined, { option: true }],
  signedIn: [{}, { option: true }],
  stampTraces: [undefined, { option: true }],
  stampAlso: [[], { option: true }],
  videoFrom: ["loaded", { option: true }],
  htmlMoments: ["fails", { option: true }],
  mask: [[], { option: true }],
  htmlMask: [[], { option: true }],
  safeParams: [[], { option: true }],
  scenario: [undefined, { option: true }],

  async session(
    {
      browser,
      baseURL,
      actionTimeout,
      navigationTimeout,
      shown,
      recordingSize,
      signedIn,
      stampTraces,
      stampAlso,
      videoFrom,
      htmlMoments,
      mask,
      htmlMask,
      safeParams,
      scenario,
    },
    use,
    testInfo,
  ) {
    const session: Session = sessionOf(
      browser,
      baseURL,
      { shown, recordingSize, signedIn, stampTraces, stampAlso, videoFrom, htmlMoments, mask, htmlMask, safeParams, scenario },
      { actionTimeout, navigationTimeout },
      testInfo,
    );
    await use(session);
    await session.finish();
  },

  async context({ session }, use) {
    await use(await session.context());
  },

  async page({ session, context: _ }, use) {
    await use(await session.actors.open(onlyActor));
  },

  async proof({ session }, use) {
    await use(session.proof);
  },

  async actors({ session }, use) {
    await use(session.actors);
  },

  async variant(
    { scenario }: { scenario: ScenarioOption | undefined },
    use: (value: unknown) => Promise<void>,
  ) {
    await use(scenario?.value);
  },
}));

/** Everything a proof's body can ask for, with `variant` typed as the table's values. */
export type VariationArgs<V> = Omit<
  PlaywrightTestArgs & PlaywrightTestOptions & PlaywrightWorkerArgs & PlaywrightWorkerOptions,
  keyof ProofOptions
> &
  ProofOptions & { proof: Proof; actors: Actors; variant: V };

/** The same choices a test of Playwright's takes. In an entry of a table they are for that variation alone. */
export interface VariationOptions {
  /** Settings, as `test.use` takes them: `{ viewport: { width: 390, height: 844 } }`, or one of Playwright's `devices`. */
  use?: Record<string, unknown>;
  tag?: string | string[];
  annotation?: TestDetailsAnnotation | TestDetailsAnnotation[];
  /** Leave it out, and maybe why. */
  skip?: boolean | string;
  /** Leave it out because it is broken, and maybe how. */
  fixme?: boolean | string;
  /** It is known to fail, and maybe why. */
  fail?: boolean | string;
  /** Give it three times as long. */
  slow?: boolean | string;
  /** Run nothing else. */
  only?: boolean;
}

export interface ClaimOptions extends VariationOptions {
  /** What the whole claim is, in plain sentences. */
  description?: string;
}

function marked({ use, skip, fixme, fail, slow }: VariationOptions): void {
  if (use) {
    // A device names the browser it is of, and that can't change within a file. Its screen and touch can.
    const { defaultBrowserType: _, ...settings } = use as Record<string, unknown> & { viewport?: unknown };
    checkSettings(settings);
    // The config's recording has the shape of the config's window.
    test.use({ ...(settings.viewport && !("recordingSize" in settings) ? { recordingSize: settings.viewport } : {}), ...settings } as never);
  }
  for (const [mark, why] of [["skip", skip], ["fixme", fixme], ["fail", fail], ["slow", slow]] as const) {
    if (why) test[mark](true, typeof why === "string" ? why : undefined as never);
  }
}

function claimed<V>(place: ReturnType<typeof callerOf>, only: boolean, claim: string, table: Record<string, V>, body: (args: VariationArgs<V>, testInfo: TestInfo) => Promise<void> | void, options: ClaimOptions): void {
  const entries: [string, V][] = Object.entries(table);
  if (entries.length === 0) throw new Error(`variations("${claim}") needs at least one entry.`);
  const wrong: [string, string] | undefined = misspeltField(options);
  if (wrong) throw new Error(`The options of variations("${claim}") have ${wrong[0]}. Did you mean ${wrong[1]}?`);
  const headings = new Map<string, string>();
  for (const [name, value] of entries) {
    const heading: string = titleFieldOf(value) ?? titleOf(name);
    const twin: string | undefined = headings.get(heading);
    if (twin !== undefined) throw new Error(`Two entries of variations("${claim}") are both called "${heading}": ${twin} and ${name}. Give one another title.`);
    headings.set(heading, name);
    const slip: [string, string] | undefined = misspeltField(value);
    if (slip) throw new Error(`The entry "${name}" of variations("${claim}") has the field ${slip[0]}. Did you mean ${slip[1]}? Data of your own needs a name that is less like it.`);
  }
  calledAt(place, (only || options.only ? test.describe.only : test.describe) as typeof test.describe.only)(claim, { ...(options.tag !== undefined && { tag: options.tag }), ...(options.annotation && { annotation: options.annotation }) } as TestDetails, () => {
    marked(options);
    for (const [name, value] of entries) {
      test.describe(() => {
        const description: string | undefined = descriptionOf(value);
        const title: string | undefined = titleFieldOf(value);
        const params: Record<string, string> | undefined = paramsOf(value);
        const own: VariationOptions = choicesOf(value);
        marked(own);
        test.use({
          scenario: {
            group: claim,
            name,
            ...(options.description && { groupDescription: options.description.trim() }),
            ...(title && { title }),
            ...(description && { description }),
            ...(params && { params }),
            value,
          },
        });
        const annotation: TestDetailsAnnotation[] = [
          { type: variationMark, description: claim },
          // One that is skipped never says these itself.
          ...(title ? [{ type: variationTitle, description: title }] : []),
          ...(description ? [{ type: variationSays, description }] : []),
          ...[own.annotation ?? []].flat(),
        ];
        calledAt(place, (own.only ? test.only : test) as typeof test.only)(name, { ...(own.tag !== undefined && { tag: own.tag }), annotation } as TestDetails, body as never);
      });
    }
  });
}

/**
 * One claim, several variations of it: one test per entry of `table`, each with its own video,
 * grouped under `claim` in the player and summary. The body gets the entry as `variant`.
 *
 *     variations("a member pays for the Pro plan", {
 *       card: { description: "The member pays with a Visa test card. The plan turns to Pro.", method: "card" },
 *       paypal: { title: "Pay With PayPal", description: "…", method: "paypal" },
 *       phone: { description: "The same on a phone.", method: "card", use: devices["Pixel 7"] },
 *     }, async ({ actors, proof, variant }) => { … }, { description: "A member upgrades from Free to Pro." });
 *
 * Each entry's key is shown as a Title Case heading ("paypal" → "Paypal"), or its `title`. Its
 * `description` is plain-language text for the overview card; the options' `description` says what
 * the whole claim is. An entry, and the options, can also have what a test of Playwright's takes:
 * see `VariationOptions`. `variations.only` and `variations.skip` work as Playwright's do.
 */
export function variations<V>(
  claim: string,
  table: Record<string, V>,
  body: (args: VariationArgs<V>, testInfo: TestInfo) => Promise<void> | void,
  options: ClaimOptions = {},
): void {
  claimed(callerOf(variations), false, claim, table, body, options);
}

variations.only = function only<V>(claim: string, table: Record<string, V>, body: (args: VariationArgs<V>, testInfo: TestInfo) => Promise<void> | void, options: ClaimOptions = {}): void {
  claimed(callerOf(only), true, claim, table, body, options);
};
variations.skip = function skip<V>(claim: string, table: Record<string, V>, body: (args: VariationArgs<V>, testInfo: TestInfo) => Promise<void> | void, options: ClaimOptions = {}): void {
  claimed(callerOf(skip), false, claim, table, body, { ...options, skip: options.skip || true });
};
