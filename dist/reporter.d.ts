import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestError, TestResult, TestStep } from "@playwright/test/reporter";
import { type ReadTrail } from "./types.js";
export interface ProofReporterOptions {
    /** What the run is about, shown first: "Checkout with PayPal". Default: PROOF_TITLE. */
    title?: string;
    /** The web address of the change or ticket it belongs to. Default: PROOF_LINK. */
    link?: string;
    /** Where run folders go. Default: `out` beside the config. */
    out?: string;
    /** A `ReadTrail`, or the path of a module exporting `readTrail`. Leave out for no server lane. */
    trail?: string | ReadTrail;
    /** The label of where it ran (local, staging…). Default: PROOF_AGAINST, or the app's host, or "local" for this machine. */
    against?: string;
    /** Put the recordings and HTML captures inside index.html so the file alone plays. Default: true. */
    inline?: boolean;
    /** Also export each flow as a video with its steps, checks and server lane drawn on (videos/). Default: PROOF_VIDEO=1. */
    video?: boolean;
    /** The version of the app under test, when you know it: a commit, a tag. Default: PROOF_COMMIT. */
    commit?: string;
    /** The app's own folder on this machine, to read its commit from. Default: PROOF_APP. */
    app?: string;
    /**
     * Secrets found in the player that are harmless, by the name the search gives them, such as
     * `cookie "sid"`. The player says that you said so. Default: PROOF_HARMLESS, one per line.
     */
    harmless?: string[];
    /** An existing player (its folder or index.html) to put this run's proofs into. Default: PROOF_INTO. */
    into?: string;
    /** A CSS file with your own colours and fonts, for the player and its videos. Default: PROOF_THEME. */
    theme?: string;
    /** An earlier run or player: each proof stands beside its recording there. "last" is the newest run in `out`. Default: PROOF_BEFORE. */
    before?: string;
}
/** Set by the command: what was typed after it, as options. It wins over what the config says. */
export declare const flagsGiven = "PROOF_FLAGS";
/** Set by the command: the address that was asked for. */
export declare const addressAsked = "PROOF_ASKED";
export default class ProofReporter implements Reporter {
    private readonly startedAt;
    private isShard;
    private readonly tries;
    private gatheredSoFar;
    private suite;
    private maxFailures;
    private configFile;
    private projects;
    /** What is wrong with its options. Thrown from the constructor it would come with Playwright's own lines around it. */
    private readonly wrong;
    private readonly options;
    private against;
    private subject;
    private root;
    private trail;
    private trailRead;
    private readonly inline;
    private readonly video;
    private into;
    private before;
    private readonly commit;
    private app;
    private theme?;
    /** Each address this run proved against, and which version it found there. */
    private readonly versions;
    /** Says that the run is still going. */
    private going;
    /** Undefined when Playwright only lists the tests. */
    private folder;
    private readonly harmless;
    /** Only this run's own processes have it. */
    private readonly key;
    private launch;
    private lookedAt;
    private drafted;
    constructor(given?: ProofReporterOptions);
    onBegin(config: FullConfig, suite: Suite): void;
    /** Everything that can be wrong is said before anything is recorded, not after. */
    private settle;
    /** Ends the run here, with one sentence. Playwright would only note that a reporter threw, and go on. */
    private stop;
    /** A new folder. Names are to the minute, and another run may be asking for the same one now. */
    private claimed;
    /** Where something was recorded, in order. */
    private readonly addresses;
    private get parts();
    /** Looked up until it is found, while the app is still running. */
    private versionAt;
    /** Where a test ran: what it recorded says so when it has an address of its own. */
    private baseUrlOf;
    /** The app may run only while its test does, so the version is looked for from the first steps on. */
    onStepEnd(test: TestCase, _result: TestResult, step: TestStep): void;
    onTestEnd(test: TestCase, result: TestResult): void;
    /** The player as it stands, so a run that is killed leaves what it had. It never slows the run by more than a twentieth. */
    private draft;
    /** Every value this run must not show, and every one that lets someone in. */
    private get known();
    /**
     * The run as it may be read. Each proof cleaned its own texts already. This also covers what was
     * learned later, by another proof, and what only the reporter hears: errors and server rows.
     */
    private clean;
    /** Another app may have the port: said when what answered is not of the repo the proofs are in. */
    private get elsewhere();
    /** Where the run was: the first address something was recorded at, or else the one it was meant for. */
    private get address();
    /** The run around these proofs. A proof against another address than the first one says so itself. */
    private runOf;
    /** Every proof the run chose, in order, each followed by its earlier tries. */
    private told;
    private flowOf;
    onEnd(result?: FullResult): Promise<{
        status: FullResult["status"];
    } | undefined>;
    /** Writes the run's files, with as much as fits inside index.html. */
    private write;
    /** For the pictures and the videos. Without it the pictures go in at their full size. */
    private ownBrowser;
    /** Puts the recordings of the version before beside this run's own, and says what changed. */
    private compare;
    /** What came of the player to update. */
    private updateInto;
    /** Something broke before or around the tests, such as a flow that doesn't load. Playwright prints it. */
    onError({ message }: TestError): void;
    printsToStdio(): boolean;
    private exportVideos;
    private withLanes;
}
