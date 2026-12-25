import type { TestCase } from "@playwright/test/reporter";
/** Which tests of a run are proofs, and why one of them has nothing to show. */
/** The annotation on a test that `variations()` made. It says of which claim. */
export declare const variationMark = "variation of";
/** What a variation is called and what it is, for one that never ran. */
export declare const variationTitle = "variation title";
export declare const variationSays = "variation description";
/** The variation a test is, as its file says it. */
export declare function variationOf(test: TestCase): {
    group: string;
    name: string;
    title?: string;
    description?: string;
} | undefined;
/** Why it is marked to fail, as a sentence. */
export declare function knownFor(test: TestCase): string | undefined;
export declare function claimOf(test: TestCase): string | undefined;
/** The spec file a test is written in. */
export declare function specFileOf(test: TestCase): string;
/**
 * A test is a proof when it left a record, or, for one that never got that far, when it is written
 * with `proof`. `all` tells where the next test in the file begins, and `recorded` which ones left a
 * record in the run folder.
 */
export declare function isProof(test: TestCase, all: TestCase[], recorded?: ReadonlySet<TestCase>): boolean;
export interface Around {
    all: TestCase[];
    /** Playwright's word for how the whole run ended. */
    ended: string;
    maxFailures: number;
}
/** What the test says about being skipped, or what kept it from starting. */
export declare function reasonOf(test: TestCase, { all, ended, maxFailures }: Around): string | undefined;
