import type { Page } from "@playwright/test";
/** One page's recording. */
export interface Size {
    width: number;
    height: number;
}
export declare class Film {
    private readonly page;
    readonly path: string;
    private readonly size;
    /** The runner's clock at the film's first moment. */
    startedAt: number | undefined;
    endedAt: number | undefined;
    /** Why there is no film, in words. */
    missing: string | undefined;
    /** The size of the recording. */
    private picture;
    /** The last few pictures of the page the browser drew, for `still`. A recording holds 25 in a second, and may miss one. */
    private readonly latest;
    private starting;
    private stopping;
    constructor(page: Page, path: string, size: Size | undefined);
    /**
     * How much of a window the whole picture is, in the window's own pixels: a small window is filmed at
     * its size, in the picture's corner, and a large one is made to fit.
     */
    shows(window: Size): Size | undefined;
    /** Starts it once. Later calls wait for the same start. Never throws: `missing` says what went wrong. */
    start(): Promise<void>;
    private begin;
    /** A window that a page opened at a size of its own is not told by Playwright how large it is. */
    private measured;
    private roll;
    /**
     * The page as it was drawn when something on it was pressed, when the browser drew it just before: the
     * recording may not have it. `since` is when what was pressed came to its place. "unseen" means that it
     * was never drawn there before it was pressed. Asked a moment later, when the pictures have arrived.
     */
    still(pressed: number, since: number | "unseen" | undefined): Buffer | "unseen" | undefined;
    /** The first picture drawn from a moment on. */
    after(ms: number): Buffer | undefined;
    /** When the page was last drawn anew. */
    get drawnAt(): number | undefined;
    /** Ends it and writes the file. Never throws: a proof stands without its film, and says why. */
    stop(): Promise<void>;
    private end;
}
