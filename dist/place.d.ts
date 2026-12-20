import type { ProofEvent, ServerRow, StepTrace, TrailRow } from "./types.js";
/**
 * Puts each server row under the step it belongs to:
 * 1. by the trace id the browser stamped on that step's requests,
 * 2. else by a sibling row of the same request that carried a trace,
 * 3. else by time, after shifting by the server clock's offset (approximate).
 */
export declare function placed(rows: ServerRow[], events: ProofEvent[], zeroAt: number, offset: number, traces?: StepTrace[]): TrailRow[];
/** Server clock minus runner clock, from the app's Date header (1 s resolution). */
export declare function clockOffset(baseUrl: string): Promise<number>;
