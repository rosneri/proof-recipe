import type { ProvenFlow } from "./types.js";
export interface InlinedVideo {
    file: string;
    base64: string;
}
/** Reads each recording into base64 and removes the file, so index.html alone carries the run. */
export declare function inlined(folder: string, flows: ProvenFlow[]): InlinedVideo[];
