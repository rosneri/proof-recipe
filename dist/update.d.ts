import { type PlayerData } from "./player.js";
import { type ProofRun, type ProvenFlow } from "./types.js";
/** Changes chosen proofs of a built player and leaves every other one as it was. */
export interface Merge {
    player: PlayerData;
    /** What is different in each proof that was recorded again, or got the recording it is compared with. */
    changes: Map<string, string[]>;
    /** Proofs that have an earlier recording beside them now, to compare with. */
    compared: string[];
    /** Titles of the proofs that were recorded again, added, taken out, and left alone. */
    replaced: string[];
    added: string[];
    removed: string[];
    /** Proofs that did not run this time, so the player keeps their earlier recording. */
    ignored: string[];
    /** Proofs the player has a newer recording of. */
    older: string[];
    /** Incoming files that had to be renamed to not write over one the player's folder has. */
    renamed: Map<string, string>;
    /** The proofs that left the player, and the ones that came into it (under their new file names). */
    dropped: ProvenFlow[];
    incoming: ProvenFlow[];
}
/**
 * Puts `incoming`'s proofs into `base`: a proof both have is replaced where it stands by the newer
 * recording, a new one is added at the end, and `remove` takes proofs out by name. Nothing else
 * changes. `onDisk` names files the player's folder already has. With `as` "before", `incoming`'s proofs
 * are what `base`'s are compared with, and with "now" the ones they replace are.
 */
export declare function mergeProofs(base: PlayerData, incoming: PlayerData | undefined, remove?: string[], onDisk?: (file: string) => boolean, as?: "before" | "now"): Merge;
export interface UpdateOptions {
    /** A run folder (or its index.html) whose proofs go into the player. */
    from?: string;
    /** Proofs to take out, by title, flow, variation or "flow/variation". */
    remove?: string[];
    /** Keep what `from` replaces beside it as "before", to compare with. */
    keepBefore?: boolean;
    /** A run or player of the version before: its recordings stand beside the player's own as "before". Goes without `from`. */
    before?: string;
    /** The player was made just now by this program, so nothing of it has to be put aside. */
    fresh?: boolean;
    /** Looks through an earlier recording for what the run that made this player must not show. */
    look?: (flow: ProvenFlow, pageOf: (file: string) => string) => ProvenFlow;
}
export interface Update extends Pick<Merge, "changes" | "compared" | "replaced" | "added" | "removed" | "ignored" | "older"> {
    index: string;
    /** What the updated player comes to: "4 proved, 1 failed". */
    headline: string;
    /** What the updated player carries, for whoever sends it. */
    contents: string;
    /** A secret of its run is in it. */
    unsafe: boolean;
    /** Where the previous player and the files it alone used were moved. */
    backup: string;
    /** When recordings to compare with were put in: the proofs there was none for. */
    alone: string[];
    /** The recordings are too large for one page together, so they are beside it. */
    apart: boolean;
    /** Proofs with no exported video in videos/, though the player's folder keeps them. */
    unexported: string[];
}
/** The page of the player at `path`: the file itself, whatever it is called, or the index.html of a folder. */
export declare function playerPage(path: string): string;
/** The folder of the player at `path` (its folder or index.html), or an error that says there is none. */
export declare function playerFolder(path: string): string;
/** Reads a player. A file name in it that leads out of its folder is refused: a player can come from anyone. */
export declare function readFrom(path: string): PlayerData;
/** Updates the player in `target` in place. What it replaces is moved out of its folder, not deleted. */
export declare function updateProofs(target: string, options: UpdateOptions): Update;
/** The run a player shows. */
export declare function runIn(path: string): ProofRun;
/** Searches a player someone has. Its run is over, so only the shapes of tokens can be looked for. */
export declare function lookedOver(path: string): ProofRun;
export declare function describeUpdate(update: Update): string;
