import type { ProofRun } from "./types.js";
/** A run that is on this machine. */
export interface KeptRun {
    folder: string;
    run: ProofRun;
}
/** Stands in a run's folder while the run is going, with the number of its process. */
export declare const goingFile = ".running";
/** How often a run says that it is still there, in milliseconds. */
export declare const goingEvery = 30000;
/** Whether the run is still being made, on this machine. */
export declare function isGoing(folder: string): boolean;
/** The runs in a folder of runs, the newest first. An export writes into its run, so when a folder was last written to says nothing. */
export declare function runsIn(folder: string): KeptRun[];
/** The name of the newest run's folder in a folder of runs. Names alone don't say it: they were made otherwise once. */
export declare function newestIn(folder: string): string | undefined;
/** What a folder takes on the disk, in bytes, as far as it may be read. */
export declare function weightOf(folder: string): number;
