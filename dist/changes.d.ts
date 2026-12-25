import type { ProvenFlow } from "./types.js";
/** What is different between two recordings of one proof: which checks are new, gone, or came out another way. */
export interface Changes {
    /** "Failed before, proved now". */
    said: string;
    /** The steps of both side by side, by their place among a recording's steps. A step only one has stands alone. */
    steps: [number | null, number | null][];
    /** For each of those rows with one step, what to say where the other would be. */
    missing: (string | null)[];
    /** What is to be said beside a check, by its place among the events. */
    before: Record<number, string>;
    now: Record<number, string>;
    /** The same in sentences, for where there is no page. */
    lines: string[];
}
export declare function changesOf(before: ProvenFlow, now: ProvenFlow): Changes;
/** What is different from the version before, in one line, for a proof that has it beside it. */
export declare function comparedText(flows: ProvenFlow[], flow: ProvenFlow): string | undefined;
/** The recording of a proof on the version before, when the player keeps one. It stands right after the proof. */
export declare function beforeOf(flows: ProvenFlow[], flow: ProvenFlow): ProvenFlow | undefined;
