import type { Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { unheard } from "./looks.js";

/** One page's recording. */

export interface Size {
  width: number;
  height: number;
}

/**
 * When a recording's second 0 is, in milliseconds after it was asked to start. Newer versions of
 * Playwright count from then and give each frame its time. Older ones begin at their first frame, so
 * for them it is after that one arrived. Both were measured on pages that show when they changed:
 * what a page does is on film a moment later than it happens, never earlier (see `behind`).
 */
const opening = { timed: 5, untimed: 35 };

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
  /** The size of the recording. */
  private picture: Size | undefined;
  private starting: Promise<void> | undefined;
  private stopping: Promise<void> | undefined;

  constructor(
    private readonly page: Page,
    readonly path: string,
    private readonly size: Size | undefined,
  ) {
    page.on("close", () => (this.endedAt ??= Date.now()));
    page.on("crash", () => (this.endedAt ??= Date.now()));
  }

  /**
   * How much of a window the whole picture is, in the window's own pixels: a small window is filmed at
   * its size, in the picture's corner, and a large one is made to fit.
   */
  shows(window: Size): Size | undefined {
    const film: Size | undefined = this.picture;
    if (!film) return undefined;
    const scale: number = Math.min(1, film.width / window.width, film.height / window.height);
    return { width: film.width / scale, height: film.height / scale };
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
    const size: Size | undefined = this.size ?? this.page.viewportSize() ?? (await this.measured());
    const first: Size | undefined = await this.roll(size);
    this.picture = size ?? first;
    // Playwright's own trace films the page small, and whoever comes second gets that size with a
    // grey border. Taking the size as it comes fills the frame.
    if (size && first && first.width < size.width) {
      await this.page.screencast.stop();
      this.picture = (await this.roll(undefined)) ?? first;
    }
  }

  /** A window that a page opened at a size of its own is not told by Playwright how large it is. */
  private measured(): Promise<Size | undefined> {
    return unheard(() => this.page.evaluate(() => ({ width: innerWidth & ~1, height: innerHeight & ~1 }))).then((size) => (size.width > 0 && size.height > 0 ? size : undefined), () => undefined);
  }

  private async roll(size: Size | undefined): Promise<Size | undefined> {
    const called: number = Date.now();
    let heard = false;
    let seen: (size: Size | undefined) => void;
    const first = new Promise<Size | undefined>((resolve) => (seen = resolve));
    this.startedAt = called + opening.timed;
    await this.page.screencast.start({
      path: this.path,
      ...(size && { size }),
      onFrame: (frame) => {
        if (!heard && typeof (frame as { timestamp?: unknown }).timestamp !== "number") this.startedAt = Date.now() + opening.untimed;
        heard = true;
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
