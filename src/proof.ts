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
import { narrator, type HtmlMoments, type Narrator, type Proof } from "./narrator.js";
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

export interface ProofOptions {
  /** The actor whose recording is the proof's video. Defaults to the first one opened. */
  shown: string | undefined;
  /** Video size; set it equal to the viewport for a sharp recording. */
  recordingSize: RecordingSize | undefined;
  /** Actor name → Playwright storage state file, written by the setup project. */
  signedIn: Record<string, string>;
  /** Stamp a W3C traceparent on every request to baseURL, one trace per step. */
  stampTraces: boolean;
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
}

interface Session {
  proof: Proof;
  actors: Actors;
  finish(): Promise<void>;
}

function sessionOf(
  browser: Browser,
  contextOptions: BrowserContextOptions,
  options: ProofOptions,
  testInfo: TestInfo,
): Session {
  const opened: Opened[] = [];
  const origin: string | undefined =
    options.stampTraces && contextOptions.baseURL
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
    ...(origin && { origin }),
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

    const context: BrowserContext = await browser.newContext({
      ...contextOptions,
      ...(state !== undefined && { storageState: state }),
      recordVideo: {
        dir: testInfo.outputDir,
        ...(options.recordingSize && { size: options.recordingSize }),
      },
    });

    shown ??= name;
    await told.watch(name, context, { shown: name === shown });
    const page: Page = await context.newPage();
    opened.push({ name, context, page });
    return page;
  }

  async function finish(): Promise<void> {
    await told.hold();
    for (const each of opened) {
      await each.context.close();
      const video: string | undefined = await each.page.video()?.path();
      if (video) {
        await testInfo.attach(`${each.name}.webm`, { path: video, contentType: "video/webm" });
      }
    }
    await told.finish(shown ?? "none");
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
  stampTraces: [true, { option: true }],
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
      shown,
      recordingSize,
      signedIn,
      stampTraces,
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
      { shown, recordingSize, signedIn, stampTraces, htmlMoments, htmlMask, scenario },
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
