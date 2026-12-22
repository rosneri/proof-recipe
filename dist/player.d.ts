import type { InlinedPage, InlinedVideo } from "./media.js";
import type { ProofRun } from "./types.js";
export declare function playerOf(run: ProofRun, videos?: InlinedVideo[], pages?: InlinedPage[], shots?: Record<string, string>): string;
/** Everything a player page carries. `diagrams` is in the order of `run.flows`. */
export interface PlayerData {
    run: ProofRun;
    diagrams: {
        sequence: string;
        pages: string;
    }[];
    pages: InlinedPage[];
    media: InlinedVideo[];
}
/** Reads the data back out of a built player, so it can be edited without its run folder. */
export declare function readPlayer(html: string): PlayerData;
export declare function pageOf({ run, diagrams, pages, media }: PlayerData): string;
