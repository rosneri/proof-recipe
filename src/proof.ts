import {
  test as base,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
  type TestInfo,
} from "@playwright/test";
import { existsSync } from "node:fs";
import { narrator, type HtmlMoments, type Narrator, type Proof } from "./narrator.js";

export { expect } from "@playwright/test";

export { recordName, type Proof, type TrackOptions } from "./narrator.js";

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
  const told: Narrator = narrator(testInfo, {
    ...(origin && { origin }),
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
}

export const test = base.extend<ProofOptions & Fixtures>({
  shown: [undefined, { option: true }],
  recordingSize: [undefined, { option: true }],
  signedIn: [{}, { option: true }],
  stampTraces: [true, { option: true }],
  htmlMoments: ["fails", { option: true }],
  htmlMask: [[], { option: true }],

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
      { shown, recordingSize, signedIn, stampTraces, htmlMoments, htmlMask },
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
