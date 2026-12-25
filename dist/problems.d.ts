import type { Page } from "@playwright/test";
import { type Addresses } from "./address.js";
import type { AppProblem } from "./types.js";
/** `url` as it is written for a reader of `page`: one on the page's own host is written as its path. */
export declare function addressOn(page: Page, url: string, rule: Addresses): string;
export declare class Problems {
    private readonly now;
    private readonly rule;
    readonly list: AppProblem[];
    /** A page is gone, so whatever the flow did next failed because of it. */
    crashed: boolean;
    constructor(/** `at` is the runner's clock, in milliseconds. */ now: () => {
        at: number;
        step: number;
    }, rule?: Addresses);
    private add;
    follow(actor: string, page: Page): void;
}
