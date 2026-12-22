import type { FullConfig, FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";
import type { ReadTrail } from "./types.js";
export interface ProofReporterOptions {
    /** Where run folders go. Default: ./out */
    out?: string;
    /** A `ReadTrail`, or the path of a module exporting `readTrail`. Leave out for no server lane. */
    trail?: string | ReadTrail;
    /** The label of where it ran (local, staging…). Default: PROOF_AGAINST or "local". */
    against?: string;
    /** Put the recordings and HTML captures inside index.html so the file alone plays. Default: true. */
    inline?: boolean;
    /** Also export each flow as a video with its steps, checks and server lane drawn on (videos/). Default: PROOF_VIDEO=1. */
    video?: boolean;
    /** An existing player (its folder or index.html) to put this run's proofs into. Default: PROOF_INTO. */
    into?: string;
}
export default class ProofReporter implements Reporter {
    private readonly startedAt;
    private readonly ended;
    private readonly against;
    private readonly root;
    private readonly trail;
    private readonly inline;
    private readonly video;
    private readonly into;
    private baseUrl;
    private folder;
    constructor(options?: ProofReporterOptions);
    onBegin(config: FullConfig): void;
    onTestEnd(test: TestCase, result: TestResult): void;
    onEnd(result?: FullResult): Promise<void>;
    private updateInto;
    printsToStdio(): boolean;
    private exportVideos;
    private withLanes;
}
