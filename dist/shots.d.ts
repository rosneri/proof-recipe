import type { ProofEvent } from "./types.js";
export declare const shotsFolder = "shots";
/** The attachment name of the n-th event's screenshot, counted from 0. */
export declare function shotName(index: number): string;
export interface ShotCopy {
    from: string;
    to: string;
}
/** Points each event at its screenshot in the run folder, and lists the files to copy there. */
export declare function placedShots(events: ProofEvent[], attached: ReadonlyMap<string, string>, prefix: string): {
    events: ProofEvent[];
    copies: ShotCopy[];
};
