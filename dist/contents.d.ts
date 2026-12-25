import type { ProofRun, ProvenFlow } from "./types.js";
/** What someone gets when a player is sent to them, in the words the player and the terminal use. */
export interface Contents {
    /** "12.4 MB, 7 proofs, 9 recordings, 3 saved pages, 41 pictures". */
    size: string;
    /** Known secrets in it: a player with one is not safe to send. */
    bad: string[];
    /** Worth a look before it is sent. */
    warnings: string[];
    /** Plain facts. */
    facts: string[];
}
export declare function megabytes(bytes: number): string;
/** Recordings nobody searched for the secrets of their own run, as when it was cut off. */
export declare function unsearched(flows: ProvenFlow[]): ProvenFlow[];
/** Whether a known secret is in the player that nobody has called harmless. */
export declare function isUnsafe(run: Pick<ProofRun, "flows">): boolean;
export declare function contentsOf(run: ProofRun): Contents;
/** The same for the terminal. */
export declare function contentsText(run: ProofRun): string;
