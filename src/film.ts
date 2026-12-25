import type { Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { showClicks } from "./clicks.js";

/** One page's recording. */

export interface Size {
  width: number;
  height: number;
}

/**
 * What a recording shows at its second 0, in milliseconds after it was asked to start. Measured on
 * pages that show a clock (tests/browser/moments.spec.ts). Newer versions of Playwright give each
 * frame its time and run a little behind the page. Older ones begin at the first frame to arrive.
 */
const opening = { timed: -45, untimed: 60 };

/** The size of a JPEG, from its header. */
function sizeOf(jpeg: Buffer): Size | undefined {
  for (let at = 2; at + 9 < jpeg.length; ) {
    const marker: number = jpeg[at + 1]!;
    if (marker >= 0xc0 && marker <= 0xc2) return { height: jpeg.readUInt16BE(at + 5), width: jpeg.readUInt16BE(at + 7) };
    at += 2 + jpeg.readUInt16BE(at + 2);
  }
  return undefined;
}

function lineOf(error: unknown): string {
  return String(error instanceof Error ? error.message : error).split("\n")[0] ?? "";
}

export class Film {
  /** The runner's clock at the film's first moment. */
  startedAt: number | undefined;
  endedAt: number | undefined;
  /** Why there is no film, in words. */
  missing: string | undefined;
  private starting: Promise<void> | undefined;
  private stopping: Promise<void> | undefined;

  constructor(
    private readonly page: Page,
    readonly path: string,
    private readonly size: Size | undefined,
    private readonly clicks = true,
  ) {
    page.on("close", () => (this.endedAt ??= Date.now()));
    page.on("crash", () => (this.endedAt ??= Date.now()));
  }

  /** Starts it once. Later calls wait for the same start. Never throws: `missing` says what went wrong. */
  start(): Promise<void> {
    this.starting ??= this.begin().catch((error: unknown) => {
      this.startedAt = undefined;
      const reason: string = lineOf(error);
      this.missing = /ffmpeg/.test(reason) && /Executable doesn't exist/.test(reason)
        ? "Playwright's recorder is not installed here. Run: npx playwright install ffmpeg"
        : `The recorder did not start: ${reason}`;
    });
    return this.starting;
  }

  private async begin(): Promise<void> {
    const size: Size | undefined = this.size ?? this.page.viewportSize() ?? undefined;
    const first: Size | undefined = await this.roll(size);
    // Playwright's own trace films the page small, and whoever comes second gets that size with a
    // grey border. Taking the size as it comes fills the frame.
    if (size && first && first.width < size.width) {
      await this.page.screencast.stop();
      await this.roll(undefined);
    }
    if (this.clicks) await showClicks(this.page).catch(() => undefined);
  }

  private async roll(size: Size | undefined): Promise<Size | undefined> {
    const called: number = Date.now();
    let seen: (size: Size | undefined) => void;
    const first = new Promise<Size | undefined>((resolve) => (seen = resolve));
    this.startedAt = called + opening.timed;
    await this.page.screencast.start({
      path: this.path,
      ...(size && { size }),
      onFrame: (frame) => {
        if (typeof (frame as { timestamp?: unknown }).timestamp !== "number") this.startedAt = called + opening.untimed;
        seen(sizeOf(frame.data));
      },
    });
    // A page that draws nothing sends no frame.
    return Promise.race([first, new Promise<undefined>((resolve) => setTimeout(resolve, 300))]);
  }

  /** Ends it and writes the file. Never throws: a proof stands without its film, and says why. */
  stop(): Promise<void> {
    this.stopping ??= this.end();
    return this.stopping;
  }

  private async end(): Promise<void> {
    if (!this.starting) return;
    try {
      await this.starting;
      if (this.missing) return;
      this.endedAt ??= Date.now();
      if (this.page.isClosed()) {
        // It ended when the page closed. Playwright has the file, but offers it only through `stop`.
        const kept = (this.page.screencast as unknown as { _artifact?: { saveAs(path: string): Promise<void> } })._artifact;
        await kept?.saveAs(this.path);
      } else {
        await this.page.screencast.stop();
      }
      if (!existsSync(this.path)) this.missing = "The recorder left no file.";
    } catch (error) {
      this.missing = `The recorder stopped: ${lineOf(error)}`;
    }
  }
}
