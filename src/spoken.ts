/**
 * The promise a proof's calls give back. It knows whether anyone waited for it, so a forgotten
 * `await` can be reported instead of quietly mixing up the recording.
 */
export class Spoken<T> extends Promise<T> {
  heard = false;

  /** What `.then` gives back is an ordinary promise. */
  static override get [Symbol.species](): PromiseConstructor {
    return Promise;
  }

  // `await` calls this, because the class is not Promise itself.
  override then<A = T, B = never>(done?: ((value: T) => A | PromiseLike<A>) | null, failed?: ((reason: unknown) => B | PromiseLike<B>) | null): Promise<A | B> {
    this.heard = true;
    return super.then(done, failed);
  }
}

/** Where a call was made, as an error whose stack begins at the caller of `below`. */
export function placeOf(below: (...args: never[]) => unknown): Error {
  const place = new Error();
  Error.captureStackTrace(place, below);
  return place;
}

/** The same place, saying `message`. Its stack is what Playwright finds the line in. */
export function errorAt<E extends Error>(place: Error, error: E): E {
  const lines: string = (place.stack ?? "").split("\n").slice(1).join("\n");
  error.stack = `${error.name}: ${error.message}\n${lines}`;
  return error;
}
