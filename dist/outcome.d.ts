/** What came of a run, told by the reporter to the command that started it. */
export interface Outcome {
    /** There is a player of it. Without one, no test that ran made a proof. */
    player?: true;
    /** A proof failed, or did not run. */
    failed?: true;
    /** A secret was found. */
    unsafe?: true;
    noBrowser?: true;
    /** This part of a run that is split up has no tests. */
    emptyShard?: true;
    /** Something broke outside the tests: a flow or a setup doesn't load. Playwright has said what. */
    broken?: true;
    /** Something was set wrong. */
    mistake?: true;
}
/** The variable that names the file. */
export declare const outcomeFile = "PROOF_OUTCOME";
export declare function outcomeAt(path: string): Outcome | undefined;
export declare function tell(outcome: Outcome): void;
