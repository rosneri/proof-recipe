import type { Known } from "./sealed.js";
import type { Found, ProofRun, ProvenFlow } from "./types.js";
/** Looks through every text of a proof for what would let someone in, before the proof is sent. */
/** A text of a proof, and where a reader finds it. */
export interface Place {
    text: string;
    where: string;
}
/** Every text a proof puts into the player, except its saved pages. */
export declare function placesOf(flow: ProvenFlow): Place[];
export declare function unescaped(text: string): string;
/** Where the run's own secrets stand. It names them and never repeats them. */
export declare function findKnown(places: Place[], known: Known[]): Found[];
/** Words that only look like a token. Ids are long too, so what is told is where to look, no more. */
export declare function findShaped(places: Place[]): Found[];
/** What a saved page shows and holds in its fields, without its styles, pictures and markup. */
export declare function readable(html: string): string;
/** The proof with what is found in it added to what was known to be there. */
export declare function lookedThrough(flow: ProvenFlow, pageOf: (file: string) => string, known: Known[], harmless?: string[]): ProvenFlow;
/**
 * Searches a whole run: its texts, and its saved pages in `folder`. The pages are cleaned of the
 * hidden values first, as the texts have been.
 */
export declare function searched(folder: string, run: ProofRun, known: Known[], harmless?: string[]): ProofRun;
