import type { ProvenFlow } from "./types.js";
export interface InlinedVideo {
    file: string;
    base64: string;
}
/** Reads each recording into base64 and removes the file, so index.html alone carries the run. */
export declare function inlined(folder: string, flows: ProvenFlow[]): InlinedVideo[];
/** Reads the screenshots the page maps show into data: URIs, keyed by their path. Leaves the files. */
export declare function inlinedShots(folder: string, shots: string[]): Record<string, string>;
export interface InlinedPage {
    file: string;
    html: string;
}
/** Reads each HTML capture into the player and leaves the files beside it for opening on their own. */
export declare function inlinedPages(folder: string, flows: ProvenFlow[]): InlinedPage[];
