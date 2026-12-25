import type { ProofRun } from "./types.js";
/** Stands between what a person may write at the top of summary.md and what a run writes below it. */
export declare const notesEnd = "<!-- Notes above this line are kept when the player is updated. -->";
/** The text an agent replies from: never from its memory of the run. The result comes first, and what failed before what held. */
export declare function summaryOf(run: ProofRun): string;
