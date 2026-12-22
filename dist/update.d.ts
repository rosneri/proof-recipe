import { type PlayerData } from "./player.js";
import type { ProvenFlow } from "./types.js";
/** Changes chosen proofs of a built player and leaves every other one as it was. */
export interface Merge {
    player: PlayerData;
    /** Titles of the proofs that were recorded again, added, taken out, and left alone. */
    replaced: string[];
    added: string[];
    removed: string[];
    /** Incoming proofs that recorded nothing (skipped, or their setup failed), so they changed nothing. */
    ignored: string[];
    /** Incoming files that had to be renamed to not write over a kept proof's. */
    renamed: Map<string, string>;
    /** The proofs that left the player, and the ones that came into it (under their new file names). */
    dropped: ProvenFlow[];
    incoming: ProvenFlow[];
}
/**
 * Puts `incoming`'s proofs into `base`: a proof both have is replaced where it stands, a new one is
 * added at the end, and `remove` takes proofs out by name. Nothing else changes.
 */
export declare function mergeProofs(base: PlayerData, incoming: PlayerData | undefined, remove?: string[]): Merge;
export interface UpdateOptions {
    /** A run folder (or its index.html) whose proofs go into the player. */
    from?: string;
    /** Proofs to take out, by title, flow, variation or "flow/variation". */
    remove?: string[];
}
export interface Update extends Pick<Merge, "replaced" | "added" | "removed" | "ignored"> {
    index: string;
    proved: number;
    total: number;
    /** Where the previous player and the files it alone used were moved. */
    backup: string;
    /** Proofs with no exported video in videos/, though the player's folder keeps them. */
    unexported: string[];
}
/** Updates the player in `target` in place. What it replaces is moved to `replaced/`, not deleted. */
export declare function updateProofs(target: string, options: UpdateOptions): Update;
export declare function describeUpdate(update: Update): string;
