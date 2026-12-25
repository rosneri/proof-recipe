import { expect as playwrights } from "@playwright/test";
/**
 * Playwright's `expect`, which also tells a check what it was handed. A check gets the promise of an
 * assertion, often one that began earlier or is already over, and has to know that it is one.
 * A comparison that fails while a check's argument is being written gives the check its error, so
 * the check fails under its own name.
 */
type Expect = typeof playwrights;
export declare const expect: Expect;
export {};
