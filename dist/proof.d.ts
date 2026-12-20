import { type Page } from "@playwright/test";
import { type Proof } from "./narrator.js";
export { expect } from "@playwright/test";
export { recordName, type Proof, type TrackOptions } from "./narrator.js";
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
}
export declare const test: import("@playwright/test").TestType<import("@playwright/test").PlaywrightTestArgs & import("@playwright/test").PlaywrightTestOptions & ProofOptions & Fixtures, import("@playwright/test").PlaywrightWorkerArgs & import("@playwright/test").PlaywrightWorkerOptions>;
