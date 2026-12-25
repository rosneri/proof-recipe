import type { Page } from "@playwright/test";
/**
 * Tells which page each call of the flow is about, so a check can be shown over the page it looked
 * at. Every Playwright call goes through one place in its client, with the page or frame it is
 * for; this listens there. When a version no longer has that place nothing is heard, and a check
 * is shown over the page last opened.
 */
export interface Call {
    page: Page;
    method: string;
}
/** Given something to wait for, the call goes out once that is done. */
type Listener = (call: Call | {
    route: Page | undefined;
    url: string;
}) => Promise<unknown> | undefined | void;
/** Runs the tool's own calls (a picture, a saved page), which say nothing about the flow. */
export declare function unheard<T>(work: () => T): T;
/** Calls `heard` for every call about any page of this page's browser. Returns how to stop. */
export declare function listen(to: object, heard: Listener): () => void;
/** What a person would do, or what brings another page up. Reading a value is not one of them. */
export declare function isAct(method: string): boolean;
export {};
