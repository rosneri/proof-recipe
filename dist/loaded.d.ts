import type { BrowserContext } from "@playwright/test";
/**
 * What a page has already loaded: its pictures, fonts and style sheets, by address. A capture is
 * built from these, so saving a page never sends a request of its own.
 */
export interface Loaded {
    /** The body and its type, or undefined when the browser no longer has it. */
    get(url: string): Promise<LoadedFile | undefined>;
    /** True when the page did load this address, so leaving it out is worth saying. */
    has(url: string): boolean;
}
export interface LoadedFile {
    type: string;
    body: Buffer;
}
/** Remembers the pictures, fonts and style sheets every page of `context` loads from now on. */
export declare function rememberLoaded(context: BrowserContext): Loaded;
