/**
 * The promise a proof's calls give back. It knows whether anyone waited for it, so a forgotten
 * `await` can be reported instead of quietly mixing up the recording.
 */
export class Spoken extends Promise {
    heard = false;
    /** What `.then` gives back is an ordinary promise. */
    static get [Symbol.species]() {
        return Promise;
    }
    // `await` calls this, because the class is not Promise itself.
    then(done, failed) {
        this.heard = true;
        return super.then(done, failed);
    }
}
/** Where a call was made, as an error whose stack begins at the caller of `below`. */
export function placeOf(below) {
    const place = new Error();
    Error.captureStackTrace(place, below);
    return place;
}
/** The same place, saying `message`. Its stack is what Playwright finds the line in. */
export function errorAt(place, error) {
    const lines = (place.stack ?? "").split("\n").slice(1).join("\n");
    error.stack = `${error.name}: ${error.message}\n${lines}`;
    return error;
}
