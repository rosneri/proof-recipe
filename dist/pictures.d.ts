import type { Browser } from "@playwright/test";
/** The pictures of a run, small enough to go inside the player and stored once each. */
export interface InlinedPicture {
    file: string;
    /** A data: address. */
    data: string;
}
/** How a data: address of this file begins. */
export declare function dataOf(file: string): string;
/** Reads the pictures into the player's own form. Without a browser they go in as they are. */
export declare function inlinedPictures(folder: string, files: string[], browser: Browser | undefined): Promise<InlinedPicture[]>;
