import type { Locator, Page, TestInfo } from "@playwright/test";
/**
 * Sees every assertion and wait a test makes, so a check can tell whether it tested anything.
 *
 * Playwright offers no public way to ask this from inside a test: it keeps one step per assertion
 * or call and tells only the reporter, after the test. So this listens where the steps are added.
 * When a version no longer has that place, `sees` is false and a check trusts what it was handed.
 */
/** An assertion, or a wait for something named. */
export interface Tested {
    kind: "assertion" | "wait";
    /** What it looks for, in words: `“#plan” to have text "Pro"`. */
    what?: string;
    done: boolean;
    /** What it threw, or what a soft assertion kept to itself. */
    error?: unknown;
    /** Its error was handed to the check instead of thrown: see `refused`. */
    handed?: true;
    /** It compared something that is always there: an element itself, or a promise. */
    nothing?: string;
    /** The page it looks at, when it says so itself. */
    page?: Page;
    /** The element it looks at, when it was written with this tool's `expect`. */
    element?: Locator;
    /** Someone holds its promise as `following` gave it, so a check that is handed it knows. */
    followed?: true;
    /** That promise was waited for outside a check, perhaps as part of another one. */
    waited?: true;
}
/** What belongs to one check. */
export interface Claim {
    /** Begun while the check's assertion was being written or run. All of it must finish and hold. */
    own: Tested[];
    /** Something that tests nothing was begun: a click, a page load, a pause. */
    acted: boolean;
    /** The pages it looked at, in order. */
    pages: Page[];
    /** It looked at a page this tool doesn't follow. */
    strange?: true;
    /** Its arguments are being worked out: the check itself has not been called yet. */
    open?: true;
}
/** The assertion or wait this promise is of, if it is one. */
export declare function answerFor(promise: unknown): Tested | undefined;
/** Calls an assertion or a wait, and remembers which one the promise it gives is of. */
export declare function following<T>(work: () => T, about?: {
    page?: unknown;
    element?: unknown;
    nothing?: string;
}): T;
/**
 * An assertion that failed at once. While a check's argument is being worked out its error goes to the
 * check, as a promise that breaks; anywhere else it is thrown as usual.
 */
export declare function refused(error: unknown): Promise<never>;
/** Says that the comparison that is running now compares something that is always there. */
export declare function comparedNothing(what: string): void;
export declare function emptyClaim(): Claim;
export declare class StepWatch {
    private readonly softFailure;
    /** False when this Playwright version doesn't show its steps. */
    readonly sees: boolean;
    private readonly claims;
    private readonly running;
    private readonly begun;
    private lastWait;
    private readonly opened;
    /** `softFailure` is told of a soft assertion that failed outside every check. */
    constructor(testInfo: TestInfo, softFailure?: (error: unknown) => void);
    private stepBegan;
    /** Counts something as testing, for what Playwright has no step for. Call `end` when it is over. */
    begin(kind: Tested["kind"], what?: string): Tested;
    end(tested: Tested, error?: unknown): void;
    /** Counts `work` as a wait for something named. */
    wait<T>(what: string, work: () => Promise<T>): Promise<T>;
    /**
     * Everything begun from here on belongs to the returned claim, until `close`. A check opens it
     * before its arguments are worked out, so an assertion written as an argument is counted too.
     */
    open(): {
        claim: Claim;
        close: () => void;
    };
    /** The check that is being written or run where this is called from. */
    now(): Claim | undefined;
    /** What broke while a check's arguments were worked out, so the check itself was never called. */
    neverCalled(): unknown;
    within<T>(claim: Claim, work: () => T): T;
    /**
     * What was already running when a check was handed a promise nobody knows: possibly that promise, or
     * part of it. One whose own promise is known, and was never waited for, can't be.
     */
    alreadyRunning(claim: Claim): Tested[];
    /** What the test was in the middle of, in words: "click the button “Save”". */
    doing(): string | undefined;
    /** The last wait that ended, for a check handed the answer of a wait begun before it. */
    waitBefore(claim: Claim): Tested | undefined;
}
