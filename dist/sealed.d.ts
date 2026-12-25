import type { Secret } from "./hidden.js";
/**
 * How a worker tells the reporter which values must not end up in the player. They pass through a
 * file, so they are encrypted with a key that only this run's processes hold, and that is gone
 * when the run is.
 */
/** Set by the reporter for the workers it starts. */
export declare const sealingKey = "PROOF_KEY";
/** The sealed file's name among the parts of a proof. */
export declare const sealedName = "known.sealed";
export interface Known extends Secret {
    /** "hidden" ones are taken out of every text. "session" ones let someone in, and are searched for. */
    kind: "hidden" | "session";
}
export declare function newKey(): string;
export declare function seal(known: Known[], key: string): Buffer;
export declare function unseal(sealed: Buffer, key: string): Known[];
