import type { PlayerData } from "./player.js";
/** A saved page as a still: no script, no hidden field, no comment, and links that hold nothing and lead nowhere. */
export declare function stillPage(html: string): string;
export declare const madeBefore = "Made before honest results: run it again to know. Its recording and pictures could not be cleaned, nor values that should have been masked.";
/** The same player with its proofs marked, its addresses cleaned and its saved pages made still. */
export declare function broughtUp(player: PlayerData): PlayerData;
