import type { ProvenFlow } from "./types.js";
/**
 * The clock a viewer watches by. The recording runs at real speed and stands still at each check
 * long enough to read it, and a moment at each click, to see where it lands. A step or a hint that
 * would be gone before it was read stands for as long as it lacks. That time counts: a moment has
 * one time wherever it is written.
 */
/** Where the recording stands still, for how long, and for what: something said, or a click. */
export interface Hold {
    /** The moment of the recording it stands on, and when a viewer sees it begin. */
    at: number;
    seen: number;
    for: number;
    /** Its place among the proof's events, or among its touches. */
    event?: number;
    touch?: number;
}
export interface Clock {
    holds: Hold[];
    /** When each event comes, in the order of the proof's events. */
    moments: number[];
}
/** How long an exported video stands on a check that held. It stands at no click or step: a viewer sees that as stutter. */
export declare const inVideo = 1.5;
/**
 * A recording runs a little behind the page. A check holds the moment something shows, and that is on
 * film only after this. The proof waits as long after a check before it does anything on the page.
 */
export declare const behind = 0.1;
type Watched = Pick<ProvenFlow, "events" | "touches" | "cuts">;
/** With `check`, the clock of a video: it stands that long on a check that held, on a failure to read it, and nowhere else. */
export declare function clockOf({ events, touches, cuts }: Watched, check?: number): Clock;
/** When a moment of the recording is seen. */
export declare function seenAt({ holds }: Clock, at: number): number;
/** "0:42", "12:07". */
export declare function clockText(seconds: number): string;
/** The time of a proof's failure as the player shows it. */
export declare function failedAt(flow: Watched & Pick<ProvenFlow, "failedAt">): string | undefined;
export {};
