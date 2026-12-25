import type { Page } from "@playwright/test";
import { Film, type Size } from "./film.js";
import type { Clip, Cut } from "./types.js";
export declare class Reel {
    private readonly path;
    private readonly leaves;
    private readonly cuts;
    /** Per actor, the page they used last. */
    private readonly lastOf;
    private last;
    /** `path` names the file of the n-th page's recording. */
    constructor(path: (index: number) => string);
    add(actor: string, page: Page, filmed: {
        size?: Size;
    } | undefined): number;
    film(index: number): Film | undefined;
    indexOf(page: Page): number | undefined;
    pageAt(index: number | undefined): Page | undefined;
    /** The page in use now, or the one `actor` used last. */
    current(actor?: string): number | undefined;
    private firstOf;
    /** A page is being used. `cut` when the viewer should see it from now on. */
    use(index: number, cut: boolean): void;
    cut(index: number): void;
    /** The window is gone: what is left to see is the page its actor was on before it. */
    private closed;
    /** The start of the earliest recording: second 0. */
    zero(): number | undefined;
    stop(): Promise<void>;
    clips(seconds: (ms: number) => number, fileOf: (index: number) => string): Clip[];
    /** The cuts worth making, given the moments something was said and on which page. */
    settled(seconds: (ms: number) => number, shown: string, said: {
        ms: number;
        page: number;
    }[]): Cut[];
}
