import { type Claim, type StepWatch } from "./watch.js";
/** Decides whether a check tested something and all of it held. */
/** What a check may be given: an assertion's promise, a function that makes assertions, or a value. */
export type Assertion = Promise<unknown> | (() => unknown) | boolean | null | undefined | void;
declare function firstLine(error: unknown): string;
/** Thrown for a check that was written wrong, not for one that did not hold. */
export declare class UnclearCheck extends Error {
}
/**
 * Waits for what a check was given. Returns when it held; throws when it did not, or when nothing
 * was tested. `soft` is the failure of a soft assertion: the check failed and the flow goes on.
 */
export declare function judged(watch: StepWatch, claim: Claim, given: unknown): Promise<{
    soft?: unknown[];
    tested: string[];
}>;
export { firstLine };
