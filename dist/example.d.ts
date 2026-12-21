/** The parts of a run that say what it proved, without when, how long, or which ids. */
export declare function fingerprintOf(run: {
    flows: Array<Record<string, unknown>>;
}): unknown;
/** A hash of everything that decides what the self-test's example shows. */
export declare function inputsHash(root: string, inputs: string[]): string;
/** What the example's hash covers: the self-test flows, the recorder and player, and their checks. */
export declare const exampleInputs: string[];
