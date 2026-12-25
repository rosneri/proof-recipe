import type { ProvenFlow } from "../types.js";
/** The proofs as plain words, for a place that runs no scripts, and until the page's script has run. */
export declare function escaped(text: string): string;
/** `pictured` is the proof the page opens on, with its picture. */
export declare function plainOf(flows: ProvenFlow[], pictured?: {
    flow: ProvenFlow;
    picture: string;
}): string;
