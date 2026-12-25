/** Playwright writes a test down where `test()` is called, so one made in here would stand in this package. */
interface Place {
    file: string;
    line: number;
    column: number;
}
/** Where `below` was called, before any source map is applied: whoever reads it applies them. */
export declare function callerOf(below: (...args: never[]) => unknown): Place | undefined;
/** The same function, called from `place` as far as a stack trace can tell. */
export declare function calledAt<Args extends unknown[], Result>(place: Place | undefined, call: (...args: Args) => Result): (...args: Args) => Result;
export {};
