import type { ProofEvent, ServerRow, StepTrace, TrailRow } from "./types.js";
/** Every trace id this tool makes begins like this, so another proof's rows can be told apart. */
export declare const traceMark = "70726f6f";
/** The step reached at a second, counted from 0; -1 before the first. */
export declare function stepAt(events: ProofEvent[], second: number): number;
/**
 * Puts each server row under the step it belongs to, and says how it was matched:
 * 1. by the trace id the browser stamped on that step's requests,
 * 2. else by a sibling row of the same request that carried a trace,
 * 3. else by time (approximate, and the row may be another proof's).
 * A row that carries another proof's trace is left out. Times are shifted from the server's clock
 * to the runner's, so a row stands at its moment of the video.
 */
export declare function placed(rows: ServerRow[], events: ProofEvent[], zeroAt: number, offset: number, traces?: StepTrace[]): TrailRow[];
/** Server clock minus runner clock, from the app's Date header. */
export declare function clockOffset(baseUrl: string): Promise<number>;
