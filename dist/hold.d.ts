/**
 * How long the flow itself waits after each thing it says. It needn't: whoever watches gets the time
 * to read from the player, which stands still for it (see `clockOf`).
 */
export declare function minimumHold(): number;
/** The recording goes on this long after the last thing said, so that is on it. */
export declare function tailHold(): number;
/** Stops at one that is no length of time, before anything is recorded. */
export declare function checkHolds(): void;
export declare function waitBeforeNext(sinceLast: number, hold?: number): number;
