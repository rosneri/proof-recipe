/** Every step, hint and check stays on screen at least this long, so a viewer can read it. */
export declare const minimumHold: number;
/** The last thing said stays this long before the recording ends. */
export declare const tailHold: number;
export declare function waitBeforeNext(sinceLast: number, hold?: number): number;
