import type { InlinedPage, InlinedVideo } from "./media.js";
import type { InlinedPicture } from "./pictures.js";
import { type ProofRun } from "./types.js";
/** The page of a run. What `inside` holds plays from the one file, and the rest from files beside it. */
export declare function playerOf(run: ProofRun, inside?: Partial<Omit<PlayerData, "run">>): string;
export declare function playerDataOf(run: ProofRun, { media, pages, pictures, theme }?: Partial<Omit<PlayerData, "run">>): PlayerData;
/** Everything a player page carries. */
export interface PlayerData {
    run: ProofRun;
    pages: InlinedPage[];
    media: InlinedVideo[];
    pictures: InlinedPicture[];
    /** CSS after the player's own, from the theme it was made with. */
    theme?: string;
}
/** Reads the data back out of a built player, so it can be edited without its run folder. */
export declare function readPlayer(html: string): PlayerData;
export declare function pageOf({ run, pages, media, pictures, theme }: PlayerData): string;
