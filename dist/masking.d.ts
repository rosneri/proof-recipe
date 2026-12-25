import type { BrowserContext, Page } from "@playwright/test";
import { type Secret } from "./hidden.js";
/**
 * Hides what must not be seen on the live page, so it is in no recording, picture or saved page.
 *
 * It changes how the page looks and nothing else: no element, attribute or size changes, a hidden
 * field can still be filled and a hidden button clicked. The styles are the page's own only in
 * name (an adopted style sheet), are there before anything is drawn, and reach into frames, popups
 * and shadow roots. Values inside a text are covered with the browser's highlights.
 *
 * Anything typed into a password field counts as masked, also after "Show password".
 */
/** An element, by CSS selector, or a value wherever it is shown. `name` is what a reader sees instead. */
export type Mask = string | {
    selector: string;
    name?: string;
} | {
    value: string;
    name: string;
};
/** What a masked place looks like, on the page and in a saved one. */
export declare const covered = "#9aa0a8";
/** Where the page keeps its masks, for the capture to read. */
export declare const masksOnPage = "proof-recipe.masks";
/** Runs in every document before its own scripts. Kept as a string so it needs no bundling. */
export declare const inEveryPage: string;
/** The masks of one proof, on every page of every actor, and what they found there. */
export declare class Masks {
    private readonly rules;
    /** The latest text of each password field, so a password is not also known by its first letters. */
    private readonly typed;
    private readonly found;
    readonly matched: Set<string>;
    private readonly contexts;
    private readonly telling;
    /** The contexts someone typed a password in, with the last text of each field. */
    private readonly typedBy;
    constructor(masks?: Mask[]);
    /** The contexts someone typed a password in. */
    get typedIn(): BrowserContext[];
    /** What was typed into the password fields of a context. */
    passwordsIn(context: BrowserContext): string[];
    /** What the pages told so far, for the next one to hide from its first frame. */
    private get knownNow();
    /** A page that opens later gets them before it is drawn, not after it has asked. */
    private tellNext;
    get names(): string[];
    /** Every value to keep out of the texts: the ones named, the ones masked elements showed, and typed passwords. */
    get secrets(): Secret[];
    private get script();
    private heard;
    /** Puts the masks on every page the context has or will have. Fails when one is written wrong. */
    onto(context: BrowserContext): Promise<void>;
    private inside;
    /** On a page that was open before the masks were known. */
    now(page: Page): Promise<void>;
}
