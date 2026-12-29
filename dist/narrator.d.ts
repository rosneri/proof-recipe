import type { Browser, BrowserContext, Page, TestInfo } from "@playwright/test";
import { type Assertion } from "./assertion.js";
import { type Secret } from "./hidden.js";
import { type Mask } from "./masking.js";
import type { SignInFailed } from "./sign-in.js";
import type { ProofRecord, Scenario, Severity } from "./types.js";
export { recordName } from "./parts.js";
/** Set by the reporter for the workers it starts: this run has a trail, so requests are worth tagging. */
export declare const hasTrail = "PROOF_HAS_TRAIL";
export interface CheckOptions {
    /** How much the check matters: "critical", "major" (the default) or "minor". */
    severity?: Severity;
    /** Seconds a viewer stands on this check, from 0 to 10, in the player and the video. */
    pause?: number;
}
export interface Proof {
    /**
     * A step the flow takes. Starts a new trace id for the server lane. Name the `actor` who acts
     * in it when several are open; otherwise it is the first one to navigate or send a request.
     * Work can be written inside it: `await proof.step("Save", async () => { … })` runs it and gives
     * back what it gives back.
     */
    step(text: string, options?: StepOptions): Promise<void>;
    step<T>(text: string, work: () => Promise<T> | T, options?: StepOptions): Promise<T>;
    /** Context for the viewer (who is signed in, why we wait). */
    hint(text: string): Promise<void>;
    /**
     * Passes only when something was tested and all of it held: assertions, waits for something named,
     * or a value that is `true`. Give it the assertion itself, or a function that makes several:
     *
     *     await proof.check("The plan is Pro", expect(page.locator("#plan")).toHaveText("Pro"));
     *     await proof.check("Both saved", async () => { expect(a).toBe(1); expect(b).toBe(2); });
     *
     * One that breaks, or tests nothing, fails the proof at that line.
     */
    check(text: string, assertion: Assertion, options?: CheckOptions): Promise<void>;
    /** Says what this proof does not show. Listed next to its result. */
    notCovered(...what: string[]): void;
    /**
     * Puts a row on the timeline under the current step, for work the server lane can't see
     * (a call to another system, a job the test triggers, a database read).
     */
    note(name: string, detail?: Record<string, string>, effect?: string): void;
    /**
     * Runs `work`, timing it, and puts it on the timeline with its outcome. Returns its value and
     * rethrows its error. `result` turns the value into details to show.
     */
    track<T>(name: string, work: () => Promise<T> | T, options?: TrackOptions<T>): Promise<T>;
    /**
     * Captures the page in use as HTML now, with a label, and marks the moment on the timeline.
     * Parts HTML can't hold (WebGL, video, a frame that refuses) are kept as photos.
     */
    snapshot(text: string): Promise<void>;
}
export interface StepOptions {
    actor?: string;
}
/**
 * Which moments are captured as HTML besides `proof.snapshot`: only the failing check,
 * every check and the failure, every step, hint and check, or none.
 */
export type HtmlMoments = "fails" | "checks" | "all" | false;
export interface TrackOptions<T> {
    effect?: string;
    detail?: Record<string, string>;
    result?: (value: T) => Record<string, string>;
}
export interface NarratorOptions {
    /** Requests to this origin carry a W3C traceparent, one trace per step. Leave out for none. */
    origin?: string;
    /** Other addresses to tag, such as an API on its own host. Only those that accept the header are. */
    alsoTag?: string[];
    /** Take a picture of the page in use at each step, hint and check. Default: true. */
    screenshots?: boolean;
    /** Also capture the page as HTML at these moments. Default: "fails". */
    html?: HtmlMoments;
    /** What must not be seen: elements by selector, or values. Hidden on the page itself and in every text. */
    mask?: Mask[];
    /** More values to keep out of every text, that the page need not hide. */
    secrets?: Secret[];
    /** Parameters whose values may be shown in addresses, such as `id`. */
    safeParams?: string[];
    /** The variation of a claim this test is, written into the record for the reporter. */
    scenario?: Scenario;
    /** Who can be signed in, so that a name misspelt in a step is noticed. */
    people?: string[];
    /** The app's address, when the test has another one than its project. */
    address?: string;
}
/**
 * The core of a proof, for any fixture that opens its own browser contexts: hand it each
 * context with `watch`, give the test `proof`, and call `finish` when the test is done.
 */
export interface Narrator {
    readonly proof: Proof;
    /** Starts watching a context: tags its requests, follows its pages and, when asked, films them. */
    watch(name: string, context: BrowserContext, options?: WatchOptions): Promise<void>;
    /** Starts a video that was put off, once: that of `page`, or every one of them. */
    startVideo(page?: Page): Promise<void>;
    /** Says how long the first page took to draw, in milliseconds. A long one is named on the opening card. */
    loadedIn(milliseconds: number | undefined): void;
    /** Puts the proof's masks on a context that is not filmed, such as one that only signs someone in. */
    guard(context: BrowserContext): Promise<void>;
    /** What was typed into the password fields of such a context. */
    passwordsIn(context: BrowserContext): string[];
    /** Forgets the pages opened so far: they were not part of the flow. */
    startOver(actor: string): void;
    /** A person could not be signed in, on a page that isn't filmed. */
    signInFailed(failed: SignInFailed): void;
    /** The proof failed, and this person's sign-in was one kept from before. */
    signInWasOld(actor: string, minutes: number): void;
    /**
     * Says that this actor began signed in, for the list of what the file carries. `isKnown` tells whether the
     * password of a sign-in that was kept from before is among these values.
     */
    signedIn(name: string, isKnown?: (values: string[]) => boolean): void;
    /** Follows every page of this browser, so a page some hook of the flow opened is known for one. */
    hear(browser: Browser): void;
    /**
     * Call it when the test's body is over and before its browser closes. Marks what broke it on the
     * timeline, and gives back an error the test must still fail with: a forgotten `await`, a failed
     * check the flow caught, or a proof that checks nothing. Throw it once everything is closed.
     */
    settle(): Promise<Error | undefined>;
    /** Waits out the tail hold, so the last thing said stays on the video, and ends the filming. */
    hold(): Promise<void>;
    /** Attaches the record for the reporter. `shown` names the actor whose video is the proof's. */
    finish(shown: string): Promise<ProofRecord>;
    /** Ends without a proof: the test never asked for `proof`. */
    drop(): Promise<void>;
}
export interface WatchOptions {
    shown?: boolean;
    /**
     * Films every page of the context. `late` leaves the first one alone until `startVideo` is called
     * for it, or until the first check. Leave it out when your fixture records the context itself.
     */
    film?: {
        size?: {
            width: number;
            height: number;
        };
        late?: boolean;
    };
    /**
     * For a fixture with its own recorder: starts the shown actor's video later than its first page.
     * Called once, by `startVideo` or by the first check, and the clock starts when it returns.
     */
    start?: () => Promise<void>;
}
/** The attachment name of a page's recording, counted from 0. */
export declare function filmName(index: number): string;
export declare function narrator(testInfo: TestInfo, options?: NarratorOptions): Narrator;
