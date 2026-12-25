import type { ProofEvent, ProofRun, ProvenFlow, RunStamp, Verdict } from "./types.js";
/** What a proof came to, in the same words and colours everywhere it is shown. */
export interface Said {
    /** As it is written: "Proved", "Did not run". */
    label: string;
    sign: string;
    tone: "good" | "bad" | "none";
    /** Whether a run with it ends as failed. */
    fails: boolean;
    /** As it is counted: "2 did not run". */
    counted: string;
}
export declare const verdicts: Record<Verdict, Said>;
export declare function saidOf(flow: Pick<ProvenFlow, "verdict" | "tries" | "old">): Said;
/** The proofs a run is counted by: an earlier try of the same proof is not one of them. */
export declare function counted(flows: ProvenFlow[]): ProvenFlow[];
/** "4 proved, 1 did not run". */
export declare function headlineOf(flows: ProvenFlow[]): string;
export declare function stampOf({ against, baseUrl, commit, commitNote, startedAt }: RunStamp): RunStamp;
/** Whether an update left this proof in the player from an earlier run. */
export declare function isKept(flow: ProvenFlow, run: Pick<ProofRun, "startedAt">): boolean;
/** What the newest run came to and, apart from it, the proofs kept from earlier ones. */
export declare function headlinesOf(run: Pick<ProofRun, "flows" | "startedAt">): {
    now: string;
    kept?: string;
};
export declare function runFails(flows: ProvenFlow[]): boolean;
/**
 * A check that failed and then held was being retried, and the last answer is the one. It is the same check when it
 * has the same name, page and step, and tests the same thing: a loop gives many checks one name.
 */
export declare function withoutRetries(events: ProofEvent[]): ProofEvent[];
export interface Ended {
    /** Playwright's own word for it, or "unrun" when the test never started. */
    status: "passed" | "failed" | "timedOut" | "skipped" | "interrupted" | "unrun";
    /** What the test was marked to do. */
    expected: "passed" | "failed" | "skipped";
    events: ProofEvent[];
    /** What Playwright says went wrong. */
    error?: string;
}
/** What a proof without a single check fails with. */
export declare const nothingChecked = "This proof checks nothing, so nothing is proved.";
export declare function verdictOf({ status, expected, events, error }: Ended): Verdict;
