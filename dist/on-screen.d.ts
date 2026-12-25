import type { Page } from "@playwright/test";
import { type Secret } from "./hidden.js";
import type { Found } from "./types.js";
/** What each frame of `page` shows now. It never waits long, and never fails. */
export declare function textsOn(page: Page): Promise<string[]>;
/**
 * What was on screen at each moment. It stays in memory, because what is a secret may be learned
 * only later: a token is kept by the page after it was shown, or sent with a later request.
 */
export declare class OnScreen {
    private readonly seen;
    saw(texts: string[], where: string): void;
    /** Those of these secrets that were on screen, and at which moments. */
    found(secrets: Secret[]): Found[];
}
