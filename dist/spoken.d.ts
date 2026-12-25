/**
 * The promise a proof's calls give back. It knows whether anyone waited for it, so a forgotten
 * `await` can be reported instead of quietly mixing up the recording.
 */
export declare class Spoken<T> extends Promise<T> {
    heard: boolean;
    /** What `.then` gives back is an ordinary promise. */
    static get [Symbol.species](): PromiseConstructor;
    then<A = T, B = never>(done?: ((value: T) => A | PromiseLike<A>) | null, failed?: ((reason: unknown) => B | PromiseLike<B>) | null): Promise<A | B>;
}
/** Where a call was made, as an error whose stack begins at the caller of `below`. */
export declare function placeOf(below: (...args: never[]) => unknown): Error;
/** The same place, saying `message`. Its stack is what Playwright finds the line in. */
export declare function errorAt<E extends Error>(place: Error, error: E): E;
