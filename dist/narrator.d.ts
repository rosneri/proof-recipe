import type { BrowserContext, TestInfo } from "@playwright/test";
import type { ProofRecord, Scenario, Severity } from "./types.js";
/** The attachment the narrator writes its record to, read by the reporter. */
export declare const recordName = "proof.json";
export interface CheckOptions {
    /** How much the check matters: "critical", "major" (the default) or "minor". */
    severity?: Severity;
}
export interface Proof {
    /**
     * A step the flow takes. Starts a new trace id for the server lane. Name the `actor` who acts
     * in it when several are open; otherwise it is the first one to navigate or send a request.
     */
    step(text: string, options?: StepOptions): Promise<void>;
    /** Context for the viewer (who is signed in, why we wait). */
    hint(text: string): Promise<void>;
    /** Awaits the assertion; records "check" when it holds, "fail" (and rethrows) when it breaks. */
    check(text: string, assertion: Promise<unknown>, options?: CheckOptions): Promise<void>;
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
     * Captures the shown page as HTML now, with a label, and marks the moment on the timeline.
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
    /** Screenshot the shown page at each step, hint and check. Default: true. */
    screenshots?: boolean;
    /** Also capture the page as HTML at these moments. Default: "fails". */
    html?: HtmlMoments;
    /** Selectors whose content is blanked in HTML captures (screenshots are not changed). */
    mask?: string[];
    /** The variation of a claim this test is, written into the record for the reporter. */
    scenario?: Scenario;
}
/**
 * The core of a proof, for any fixture that opens its own browser contexts: hand it each
 * context with `watch`, give the test `proof`, and call `finish` when the test is done.
 */
export interface Narrator {
    readonly proof: Proof;
    /** Starts watching a context: stamps traces and, for the shown one, starts the video clock. */
    watch(name: string, context: BrowserContext, options?: {
        shown?: boolean;
    }): Promise<void>;
    /** Waits out the tail hold, so the last thing said stays on the video. */
    hold(): Promise<void>;
    /** Attaches the record for the reporter. `shown` names the actor whose video is the proof's. */
    finish(shown: string): Promise<ProofRecord>;
}
export declare function narrator(testInfo: TestInfo, options?: NarratorOptions): Narrator;
