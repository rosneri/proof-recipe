import { type Ended } from "./result.js";
import type { ProofRecord, ProvenFlow, RunStamp } from "./types.js";
/** "2026-01-03-0905-staging-checkout": in order of time, and said what of. */
export declare function runFolderName(startedAt: Date, against: string, about: string): string;
/** What a run is of, for the name of its folder: its title, its one flow, or how many there are. */
export declare function aboutRun(title: string | undefined, flows: string[]): string;
export declare function flowName(specFile: string): string;
export interface Ending extends Omit<Ended, "events"> {
    id?: string;
    /** Where it ran, when that isn't where the run did. */
    recorded?: RunStamp;
    flow: string;
    title: string;
    description?: string;
    project: string;
    /** What Playwright says went wrong, when the recording doesn't. */
    error?: string;
    /** Why it was skipped or never started. */
    reason?: string;
    /** What it is known to fail for, in the test's own words. */
    known?: string;
    /** Which try this is, counted from 1. */
    tries?: number;
    /** It was tried again after this. */
    triedAgain?: boolean;
    record: ProofRecord;
    video?: string;
    extraVideos: string[];
    searched?: ProvenFlow["searched"];
    /** The command that records it again. */
    again?: string;
}
export declare function provenFlow(ending: Ending): ProvenFlow;
