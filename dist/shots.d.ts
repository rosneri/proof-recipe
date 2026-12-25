export declare const shotsFolder = "shots";
export declare const snapsFolder = "snaps";
/** The name of the n-th picture a proof took, counted from 0. */
export declare function shotName(index: number): string;
/** The name of the picture that shows what the n-th touch was on, counted from 0. */
export declare function stillName(index: number): string;
/** The name of the n-th event's HTML capture, counted from 0. */
export declare function htmlName(index: number): string;
