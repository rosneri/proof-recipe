import type { ProvenFlow } from "./types.js";
export interface InlinedVideo {
    file: string;
    base64: string;
}
/** A page with more recordings than this in it is slow to open, and some browsers refuse it. */
export declare const mostInlined: number;
/** Every recording of these proofs, relative to the run folder. */
export declare function filmsOf(flows: ProvenFlow[]): string[];
export declare function sizeOf(folder: string, files: string[]): number;
/** The names a recording's exported video can have, relative to the run folder: whole or cut to its checks, as an MP4 or a WebM. */
export declare function exportsOf(file: string): string[];
/** Reads each recording into base64, so index.html alone carries the run. Leaves the files. */
export declare function inlined(folder: string, flows: ProvenFlow[]): InlinedVideo[];
/** The pictures that are shown over a proof's recording, where it doesn't show the moment itself. */
export declare function stillsOf({ events, touches }: ProvenFlow): string[];
/** Every picture of these proofs, relative to the run folder. */
export declare function picturesOf(flows: ProvenFlow[]): string[];
/** The pictures and saved pages, for a player whose parts are all beside it. */
export declare function filesBeside(flows: ProvenFlow[]): string[];
export interface InlinedPage {
    file: string;
    html: string;
}
/** Reads each HTML capture into the player and leaves the files beside it for opening on their own. */
export declare function inlinedPages(folder: string, flows: ProvenFlow[]): InlinedPage[];
/** Writes a file so that whoever opens it finds the old one or the new one, never half of it. */
export declare function writeWhole(path: string, text: string): void;
