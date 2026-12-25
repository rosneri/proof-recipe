import type { Browser } from "@playwright/test";
/**
 * Tags the app's requests with a W3C `traceparent`, so the server lane can match them to a step.
 *
 * It asks the browser itself to add the one header, below the page and below Playwright's own
 * routing. Routing would answer every cross-site permission check with "yes", repeat the app's
 * sign-in header after a redirect to another site, and switch the browser's cache off: the proof
 * would then pass where a real person's browser fails.
 */
export interface TagOptions {
    /** The app's own address. */
    origin: string;
    /** Other addresses to tag, such as an API on its own host. Each is asked first whether it accepts the header. */
    also?: string[];
    traceparent: () => string;
}
export interface Tagging {
    /** Addresses whose requests go untagged, and why. */
    readonly refused: Map<string, string>;
    stop(): Promise<void>;
}
/** Starts tagging in `browser` until `stop`. Chromium only: elsewhere it says so and tags nothing. */
export declare function tagRequests(browser: Browser | null, options: TagOptions): Promise<Tagging>;
