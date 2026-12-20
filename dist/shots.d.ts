import type { ProofEvent } from "./types.js";
export declare const shotsFolder = "shots";
export declare const snapsFolder = "snaps";
/** The attachment name of the n-th event's screenshot, counted from 0. */
export declare function shotName(index: number): string;
/** The attachment name of the n-th event's HTML capture, counted from 0. */
export declare function htmlName(index: number): string;
export interface ShotCopy {
    from: string;
    to: string;
}
/**
 * Points each event at its screenshot and HTML capture in the run folder, and lists the files
 * to copy there. An event whose file was not attached loses the reference.
 */
export declare function placedShots(events: ProofEvent[], attached: ReadonlyMap<string, string>, prefix: string): {
    events: ProofEvent[];
    copies: ShotCopy[];
};
