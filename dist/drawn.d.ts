import type { Page } from "@playwright/test";
/**
 * Watches `page` from before its first load. `ready` waits, at most five seconds, until something
 * is on screen and no more is arriving, and gives back how long the page took to draw. It never
 * throws and never waits on the page's own clock, which a flow can stop.
 */
export declare function drawing(page: Page): {
    ready: () => Promise<number | undefined>;
};
