import { type PlayerData } from "./player.js";
import type { ProofRun } from "./types.js";
/**
 * A player as one page that needs nothing beside it: for an artifact, or any place that takes a single
 * HTML file and nothing else. The recordings are inside it as base64.
 */
/** The most bytes a page may be to be published as a claude.ai artifact. */
export declare const mostInArtifact: number;
export interface Artifact {
    html: string;
    /** What it was made of. */
    player: PlayerData;
    /** Pictures and saved pages that are neither in the player nor beside it. The page does without them. */
    missing: string[];
}
/** Makes the page from the player at `path` (its folder, or its page). `only` takes the proofs of that name. */
export declare function artifactOf(path: string, { only, run, most }?: {
    only?: string;
    run?: ProofRun;
    most?: number;
}): Artifact;
