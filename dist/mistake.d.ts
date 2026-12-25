/** How the command ends, so that a script or an agent can tell what to do about it. */
export declare const exits: {
    readonly proved: 0;
    /** A proof did not hold, never ran, or checked nothing. */
    readonly failed: 1;
    /** The command, the config or a setting is wrong. Nothing was recorded. */
    readonly mistake: 2;
    /** A secret was found in what was made. */
    readonly unsafe: 3;
    /** There is no browser or no recorder to record with. */
    readonly noBrowser: 4;
    /** The app doesn't answer. */
    readonly noApp: 5;
};
/** Something to put right before it can work, in a sentence. It is shown without a stack trace. */
export declare class Mistake extends Error {
    readonly exit: number;
    constructor(message: string, exit?: number);
}
/** What someone probably meant, or nothing when none is close. */
export declare function nearest(asked: string, all: Iterable<string>): string | undefined;
/**
 * The word that was surely meant, for names that may also be someone's own: "user" is not "use", nor "paid"
 * "unpaid". A long word may have a wrong letter or two; in a short one only a slip of the fingers counts.
 */
export declare function surelyMeant(typed: string, all: Iterable<string>): string | undefined;
export declare function didYouMean(asked: string, all: Iterable<string>): string;
/** Any of these words, or a sentence that says which there are. */
export declare function oneOf<T>(value: unknown, all: readonly T[], what: string): T;
