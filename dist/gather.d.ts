import type { TestResult } from "@playwright/test/reporter";
import { type Known } from "./sealed.js";
import type { ProofRecord } from "./types.js";
/** Brings the files of one try of a proof into the run folder. */
export interface Gathered {
    record: ProofRecord;
    video?: string;
    extraVideos: string[];
    /** The values that must not be in the player, when the test could tell them. */
    known?: Known[];
}
/** `text` as part of a file name, on any system. */
export declare function safeName(text: string): string;
export declare function gathered(run: string, parts: string, testId: string, result: TestResult, prefix: string, key?: string): Gathered | undefined;
