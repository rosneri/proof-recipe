import {
  test as base,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
  type PlaywrightTestArgs,
  type PlaywrightTestOptions,
  type PlaywrightWorkerArgs,
  type PlaywrightWorkerOptions,
  type TestInfo,
} from "@playwright/test";
import { existsSync } from "node:fs";
import { hasTrail, narrator, type HtmlMoments, type Narrator, type Proof } from "./narrator.js";
import { descriptionOf, paramsOf, titleFieldOf } from "./scenarios.js";
import type { Scenario } from "./types.js";

export { expect } from "@playwright/test";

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

/** The longest a first page is waited on to go quiet, and then to draw something. */
const settleWait = 5_000;

/** Waits until a page that has loaded has something on screen. Never fails: the proof judges that. */
async function drawn(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle", { timeout: settleWait }).catch(() => undefined);
  await page
    .waitForFunction(
      () => Boolean(document.body && (document.body.innerText.trim() !== "" || document.body.querySelector("img,svg,canvas,video,input,button"))),
      undefined,
      { timeout: settleWait },
    )
    .catch(() => undefined);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))).catch(() => undefined);
}

/** Runs `start` when the page's first `goto` has drawn, or has failed, so the video shows which. */
function startOnFirstLoad(page: Page, start: () => Promise<void>): void {
  const goto: Page["goto"] = page.goto.bind(page);
  page.goto = async (url, options) => {
    page.goto = goto;
    try {
      const response = await goto(url, options);
      await drawn(page);
      return response;
    } finally {
      await start();
    }
  };
}

export interface ProofOptions {
  /** The actor whose recording is the proof's video. Defaults to the first one opened. */
  shown: string | undefined;
  /** Video size; set it equal to the viewport for a sharp recording. */
  recordingSize: RecordingSize | undefined;
  /** Actor name → Playwright storage state file, written by the setup project. */
  signedIn: Record<string, string>;
  /**
   * Where the shown actor's video begins: "loaded" (the default) once its first page has loaded, so
   * sign-in setup and the first load are left out; "opened" when its page opens, for a proof about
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
  /** Selectors whose content is blanked in HTML captures. */
  htmlMask: string[];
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
  page: Page;
  /** Where a deferred video is being written. Set once it has started. */
  filmed?: string;
}

interface Session {
  proof: Proof;
  actors: Actors;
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
  contextOptions: BrowserContextOptions,
  options: ProofOptions,
  limits: Limits,
  testInfo: TestInfo,
): Session {
  const opened: Opened[] = [];
  const origin: string | undefined =
    (options.stampTraces ?? process.env[hasTrail] === "1") && contextOptions.baseURL
      ? new URL(contextOptions.baseURL).origin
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
    mask: options.htmlMask,
  });
  let shown: string | undefined = options.shown;

  async function open(name: string): Promise<Page> {
    const already: Opened | undefined = opened.find((each) => each.name === name);
    if (already) return already.page;

    const state: string | undefined = options.signedIn[name];
    if (state !== undefined && !existsSync(state)) {
      throw new Error(`No saved sign-in for "${name}" at ${state}: run the setup project first.`);
    }

    shown ??= name;
    const deferred: boolean = name === shown && options.videoFrom === "loaded";
    const context: BrowserContext = await browser.newContext({
      ...contextOptions,
      ...(state !== undefined && { storageState: state }),
      ...(!deferred && {
        recordVideo: {
          dir: testInfo.outputDir,
          ...(options.recordingSize && { size: options.recordingSize }),
        },
      }),
    });

    // A button that never comes should not use up the whole test. Loading a page may take longer.
    if (!limits.actionTimeout) {
      context.setDefaultTimeout(actionLimit);
      context.setDefaultNavigationTimeout(limits.navigationTimeout ?? 0);
    }

    const actor: Partial<Opened> = { name, context };
    const start = async (): Promise<void> => {
      const path: string = testInfo.outputPath(`${name}-shown.webm`);
      await actor.page!.screencast.start({ path, ...(options.recordingSize && { size: options.recordingSize }) });
      actor.filmed = path;
    };
    await told.watch(name, context, { shown: name === shown, ...(deferred && { start }) });
    const page: Page = await context.newPage();
    actor.page = page;
    opened.push(actor as Opened);
    if (deferred) {
      if (!page.screencast) throw new Error('videoFrom "loaded" needs Playwright 1.59 or later: update it, or set videoFrom: "opened".');
      startOnFirstLoad(page, () => told.startVideo());
    }
    return page;
  }

  async function finish(): Promise<void> {
    const failure: Error | undefined = await told.settle();
    await told.hold();
    for (const each of opened) {
      // A page that crashed or was closed has already ended its recording.
      if (each.filmed) await each.page.screencast.stop().catch(() => undefined);
      await each.context.close().catch(() => undefined);
      const video: string | undefined = each.filmed ?? (await each.page.video()?.path().catch(() => undefined));
      // A recorder that broke leaves no file. The proof stands without it.
      if (video && existsSync(video)) {
        await testInfo.attach(`${each.name}.webm`, { path: video, contentType: "video/webm" });
      }
    }
    await told.finish(shown ?? "none");
    if (failure) throw failure;
  }

  return { proof: told.proof, actors: { open }, finish };
}

interface Fixtures {
  session: Session;
  proof: Proof;
  actors: Actors;
  /** The current variation's value from the `variations()` table (undefined outside one). */
  variant: unknown;
}

export const test = base.extend<ProofOptions & Fixtures>({
  shown: [undefined, { option: true }],
  recordingSize: [undefined, { option: true }],
  signedIn: [{}, { option: true }],
  stampTraces: [undefined, { option: true }],
  stampAlso: [[], { option: true }],
  videoFrom: ["loaded", { option: true }],
  htmlMoments: ["fails", { option: true }],
  htmlMask: [[], { option: true }],
  scenario: [undefined, { option: true }],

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
      actionTimeout,
      navigationTimeout,
      shown,
      recordingSize,
      signedIn,
      stampTraces,
      stampAlso,
      videoFrom,
      htmlMoments,
      htmlMask,
      scenario,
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
      { shown, recordingSize, signedIn, stampTraces, stampAlso, videoFrom, htmlMoments, htmlMask, scenario },
      { actionTimeout, navigationTimeout },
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

  async variant(
    { scenario }: { scenario: ScenarioOption | undefined },
    use: (value: unknown) => Promise<void>,
  ) {
    await use(scenario?.value);
  },
});

/** Everything a proof's body can ask for, with `variant` typed as the table's values. */
export type VariationArgs<V> = Omit<
  PlaywrightTestArgs & PlaywrightTestOptions & PlaywrightWorkerArgs & PlaywrightWorkerOptions,
  keyof ProofOptions
> &
  ProofOptions & { proof: Proof; actors: Actors; variant: V };

/**
 * One claim, several variations of it: one test per entry of `table`, each with its own video,
 * grouped under `claim` in the player and summary. The body gets the entry as `variant`.
 *
 *     variations("a member pays for the Pro plan", {
 *       card: { description: "The member pays with a Visa test card. The plan turns to Pro.", method: "card" },
 *       paypal: { title: "Pay With PayPal", description: "…", method: "paypal" },
 *     }, async ({ actors, proof, variant }) => { … }, { description: "A member upgrades from Free to Pro." });
 *
 * Each entry's key is shown as a Title Case heading ("paypal" → "Paypal"), or its `title`. Its
 * `description` is plain-language text for the overview card; the options' `description` says what
 * the whole claim is.
 */
export function variations<V>(
  claim: string,
  table: Record<string, V>,
  body: (args: VariationArgs<V>, testInfo: TestInfo) => Promise<void> | void,
  options: { description?: string } = {},
): void {
  const entries: [string, V][] = Object.entries(table);
  if (entries.length === 0) throw new Error(`variations("${claim}") needs at least one entry.`);
  test.describe(claim, () => {
    for (const [name, value] of entries) {
      test.describe(() => {
        const description: string | undefined = descriptionOf(value);
        const title: string | undefined = titleFieldOf(value);
        const params: Record<string, string> | undefined = paramsOf(value);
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
        test(name, body as never);
      });
    }
  });
}
