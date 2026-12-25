import type { Page } from "@playwright/test";
import { closeSync, existsSync, openSync, readSync } from "node:fs";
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

/** How large the pictures in a recording are: the video track's PixelWidth and PixelHeight, close to its start. */
function sizeOfFile(path: string): Size | undefined {
  const head = Buffer.alloc(4_096);
  const file: number = openSync(path, "r");
  const read: number = readSync(file, head, 0, head.length, 0);
  closeSync(file);
  const sides = /\xb0[\x81\x82]([^]{1,2}?)\xba([\x81\x82])([^]{2})/.exec(head.subarray(0, read).toString("latin1"));
  if (!sides) return undefined;
  const number = (letters: string): number => [...Buffer.from(letters, "latin1")].reduce((total, byte) => total * 256 + byte, 0);
  return { width: number(sides[1]!), height: number(sides[2] === "\x81" ? sides[3]!.slice(0, 1) : sides[3]!) };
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
  /** The last few pictures of the page the browser drew, for `still`. A recording holds 25 in a second, and may miss one. */
  private readonly latest: { ms: number; data: Buffer }[] = [];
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
    const window: Size | undefined = this.page.viewportSize() ?? (await this.measured());
    // A window smaller than what was asked for is filmed as it is, without a grey border.
    const smaller: boolean = window !== undefined && this.size !== undefined && window.width <= this.size.width && window.height <= this.size.height;
    const size: Size | undefined = smaller ? window : (this.size ?? window);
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
        // Older versions don't say when it was drawn, which is a few milliseconds before it arrives.
        this.latest.push({ ms: (frame as { timestamp?: number }).timestamp ?? Date.now() - 8, data: frame.data });
        if (this.latest.length > 30 || (this.latest.length > 2 && this.latest[1]!.ms < Date.now() - 1_000)) this.latest.shift();
        seen(sizeOf(frame.data));
      },
    });
    // A page that draws nothing sends no frame.
    return Promise.race([first, new Promise<undefined>((resolve) => setTimeout(resolve, 300))]);
  }

  /**
   * The page as it was drawn when something on it was pressed, when the browser drew it just before: the
   * recording may not have it. `since` is when what was pressed came to its place. "unseen" means that it
   * was never drawn there before it was pressed. Asked a moment later, when the pictures have arrived.
   */
  still(pressed: number, since: number | "unseen" | undefined): Buffer | "unseen" | undefined {
    const before = this.latest.filter(({ ms }) => ms <= pressed).at(-1);
    // A change that was drawn is drawn within a few frames. With no picture of it, there was nothing to see.
    const drawn: boolean = since !== "unseen" && (since === undefined || since < pressed - 100 || (before !== undefined && before.ms >= since));
    if (!drawn) return "unseen";
    return before && before.ms > pressed - 150 ? before.data : undefined;
  }

  /** The first picture drawn from a moment on. */
  after(ms: number): Buffer | undefined {
    return this.latest.find((each) => each.ms >= ms)?.data;
  }

  /** When the page was last drawn anew. */
  get drawnAt(): number | undefined {
    return this.latest.at(-1)?.ms;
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
      else this.picture = sizeOfFile(this.path) ?? this.picture;
    } catch (error) {
      this.missing = `The recorder stopped: ${lineOf(error)}`;
    }
  }
}
