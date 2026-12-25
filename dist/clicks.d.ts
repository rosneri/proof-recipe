import type { Page } from "@playwright/test";
/**
 * Hears where each click lands and which field is typed in, so the player can point at it. It only
 * listens, from a world of its own in the browser: nothing is drawn on the page, nothing waits, and
 * the app can't tell. What is typed is not read.
 */
/** Where someone acted on a page, in its window's pixels: a click at a point, or a field typed in. */
export interface Touch {
    ms: number;
    /** When what was touched last came to its place, by a scroll or a change of the page: just now, or never seen there yet. */
    since?: number | "unseen";
    /** When the page was first drawn after it, if what was touched stood there still. */
    stayed?: number;
    page: Page;
    kind: "click" | "type";
    x: number;
    y: number;
    width: number;
    height: number;
    /** How large the window was. */
    window: {
        width: number;
        height: number;
    };
}
/** Tells `touched` of everything done on this page from now on, some of it a moment later. Chromium only: elsewhere it hears nothing. */
export declare function hearTouches(page: Page, touched: (touch: Touch | Promise<Touch | undefined>) => void, lastCall: () => string | undefined): Promise<void>;
