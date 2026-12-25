import { type BrowserContext, type Page, type PlaywrightTestArgs, type PlaywrightTestOptions, type PlaywrightWorkerArgs, type PlaywrightWorkerOptions, type TestDetailsAnnotation, type TestInfo } from "@playwright/test";
import { type HtmlMoments, type Proof } from "./narrator.js";
import { type Mask } from "./masking.js";
import { type SignIn } from "./sign-in.js";
import type { Scenario } from "./types.js";
export { expect } from "./expect.js";
export type { SignIn } from "./sign-in.js";
export type { Mask } from "./masking.js";
export { recordName, type Proof, type StepOptions, type TrackOptions } from "./narrator.js";
export interface Actors {
    /** Opens a recorded browser context for this actor (signed in if `signedIn` names a state for it). */
    open(name: string): Promise<Page>;
}
export interface RecordingSize {
    width: number;
    height: number;
}
export type VideoFrom = "loaded" | "opened";
export interface ProofOptions {
    /** The actor the video begins with, until someone else acts. Defaults to the first one opened. */
    shown: string | undefined;
    /** Video size; set it equal to the viewport for a sharp recording. */
    recordingSize: RecordingSize | undefined;
    /**
     * Who starts signed in: for each actor's name, how they sign in, or the path of a Playwright
     * storage state that a setup of your own saved.
     */
    signedIn: Record<string, string | SignIn>;
    /**
     * Where an actor's video begins: "loaded" (the default) once their first page has loaded, so
     * sign-in setup and the first load are left out; "opened" when the page opens, for a proof about
     * what happens during that load.
     */
    videoFrom: VideoFrom;
    /**
     * Tag the app's own requests with a W3C traceparent, one trace per step, so the server lane can
     * match them. Left out, they are tagged only when the run has a trail to read.
     */
    stampTraces: boolean | undefined;
    /**
     * Other addresses to tag, such as an API on its own host: `["https://api.example.com"]`. Each
     * must accept the `traceparent` header from your pages; one that doesn't is left alone.
     */
    stampAlso: string[];
    /** Also capture the page as HTML at these moments, besides proof.snapshot. Default: "fails". */
    htmlMoments: HtmlMoments;
    /**
     * What must not be seen, in the recording, the pictures, the saved pages and every text:
     * `[".recovery-code", { selector: "#balance", name: "balance" }, { value: key, name: "API key" }]`.
     * What is typed into a password field is always hidden.
     */
    mask: Mask[];
    /** The old name of `mask`. What it lists is hidden everywhere now, not only in saved pages. */
    htmlMask: Mask[];
    /** Parameters whose values may be shown in addresses, such as `["id"]`. All others are left out. */
    safeParams: string[];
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
    /** What Playwright's own `context` and `page` are in a proof: one actor's, filmed like any other. */
    context(): Promise<BrowserContext>;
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
/** The same choices a test of Playwright's takes. In an entry of a table they are for that variation alone. */
export interface VariationOptions {
    /** Settings, as `test.use` takes them: `{ viewport: { width: 390, height: 844 } }`, or one of Playwright's `devices`. */
    use?: Record<string, unknown>;
    tag?: string | string[];
    annotation?: TestDetailsAnnotation | TestDetailsAnnotation[];
    /** Leave it out, and maybe why. */
    skip?: boolean | string;
    /** Leave it out because it is broken, and maybe how. */
    fixme?: boolean | string;
    /** It is known to fail, and maybe why. */
    fail?: boolean | string;
    /** Give it three times as long. */
    slow?: boolean | string;
    /** Run nothing else. */
    only?: boolean;
}
export interface ClaimOptions extends VariationOptions {
    /** What the whole claim is, in plain sentences. */
    description?: string;
}
/**
 * One claim, several variations of it: one test per entry of `table`, each with its own video,
 * grouped under `claim` in the player and summary. The body gets the entry as `variant`.
 *
 *     variations("a member pays for the Pro plan", {
 *       card: { description: "The member pays with a Visa test card. The plan turns to Pro.", method: "card" },
 *       paypal: { title: "Pay With PayPal", description: "…", method: "paypal" },
 *       phone: { description: "The same on a phone.", method: "card", use: devices["Pixel 7"] },
 *     }, async ({ actors, proof, variant }) => { … }, { description: "A member upgrades from Free to Pro." });
 *
 * Each entry's key is shown as a Title Case heading ("paypal" → "Paypal"), or its `title`. Its
 * `description` is plain-language text for the overview card; the options' `description` says what
 * the whole claim is. An entry, and the options, can also have what a test of Playwright's takes:
 * see `VariationOptions`. `variations.only` and `variations.skip` work as Playwright's do.
 */
export declare function variations<V>(claim: string, table: Record<string, V>, body: (args: VariationArgs<V>, testInfo: TestInfo) => Promise<void> | void, options?: ClaimOptions): void;
export declare namespace variations {
    var only: <V>(claim: string, table: Record<string, V>, body: (args: VariationArgs<V>, testInfo: TestInfo) => Promise<void> | void, options?: ClaimOptions) => void;
    var skip: <V>(claim: string, table: Record<string, V>, body: (args: VariationArgs<V>, testInfo: TestInfo) => Promise<void> | void, options?: ClaimOptions) => void;
}
