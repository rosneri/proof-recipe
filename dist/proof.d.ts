import { type Page, type PlaywrightTestArgs, type PlaywrightTestOptions, type PlaywrightWorkerArgs, type PlaywrightWorkerOptions, type TestInfo } from "@playwright/test";
import { type HtmlMoments, type Proof } from "./narrator.js";
import type { Scenario } from "./types.js";
export { expect } from "@playwright/test";
export { recordName, type Proof, type StepOptions, type TrackOptions } from "./narrator.js";
export interface Actors {
    /** Opens a recorded browser context for this actor (signed in if `signedIn` names a state for it). */
    open(name: string): Promise<Page>;
}
export interface RecordingSize {
    width: number;
    height: number;
}
export interface ProofOptions {
    /** The actor whose recording is the proof's video. Defaults to the first one opened. */
    shown: string | undefined;
    /** Video size; set it equal to the viewport for a sharp recording. */
    recordingSize: RecordingSize | undefined;
    /** Actor name → Playwright storage state file, written by the setup project. */
    signedIn: Record<string, string>;
    /** Stamp a W3C traceparent on every request to baseURL, one trace per step. */
    stampTraces: boolean;
    /** Also capture the page as HTML at these moments, besides proof.snapshot. Default: "fails". */
    htmlMoments: HtmlMoments;
    /** Selectors whose content is blanked in HTML captures. */
    htmlMask: string[];
    /** Which variation of a claim this test is. `variations()` sets it; `value` becomes `variant`. */
    scenario: ScenarioOption | undefined;
}
export interface ScenarioOption extends Scenario {
    /** The variation's own value from the table, handed to the test as `variant`. */
    value?: unknown;
}
interface Session {
    proof: Proof;
    actors: Actors;
    finish(): Promise<void>;
}
interface Fixtures {
    session: Session;
    proof: Proof;
    actors: Actors;
    /** The current variation's value from the `variations()` table (undefined outside one). */
    variant: unknown;
}
export declare const test: import("@playwright/test").TestType<PlaywrightTestArgs & PlaywrightTestOptions & ProofOptions & Fixtures, PlaywrightWorkerArgs & PlaywrightWorkerOptions>;
/** Everything a proof's body can ask for, with `variant` typed as the table's values. */
export type VariationArgs<V> = Omit<PlaywrightTestArgs & PlaywrightTestOptions & PlaywrightWorkerArgs & PlaywrightWorkerOptions, keyof ProofOptions> & ProofOptions & {
    proof: Proof;
    actors: Actors;
    variant: V;
};
/**
 * One claim, several variations of it: one test per entry of `table`, each with its own video,
 * grouped under `claim` in the player and summary. The body gets the entry as `variant`.
 *
 *     variations("a member pays for the Pro plan", {
 *       card: { description: "The member pays with a Visa test card. The plan turns to Pro.", method: "card" },
 *       paypal: { title: "Pay With PayPal", description: "…", method: "paypal" },
 *     }, async ({ actors, proof, variant }) => { … }, { description: "A member upgrades from Free to Pro." });
 *
 * Each entry's key is shown as a Title Case heading ("paypal" → "Paypal"), or its `title`. Its
 * `description` is plain-language text for the overview card; the options' `description` says what
 * the whole claim is.
 */
export declare function variations<V>(claim: string, table: Record<string, V>, body: (args: VariationArgs<V>, testInfo: TestInfo) => Promise<void> | void, options?: {
    description?: string;
}): void;
