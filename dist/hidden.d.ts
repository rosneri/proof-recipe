/** Keeps values that must not be read out of every text the tool writes. */
/** A value to keep out, and what a reader sees in its place. */
export interface Secret {
    value: string;
    /** What it is, never what it says: `recovery code`, `password field "Password"`. */
    name: string;
}
/**
 * Whether a value can be taken out of texts without taking words out with it. "Saved" or "2024"
 * stands in many sentences that have nothing to do with it, and "7391-2048" in none.
 */
export declare function hideable(value: string): boolean;
/**
 * Passwords and keys in the environment, where flows take them from. They are known also when nobody
 * types them this time, because a kept sign-in was used.
 */
export declare function fromEnvironment(names: (name: string) => boolean, env?: Record<string, string | undefined>): Secret[];
export declare function hiddenAs(name: string): string;
export declare class Hidden {
    private readonly names;
    private pattern;
    /** What holds a value too short or too common to take out of texts. */
    readonly left: Set<string>;
    constructor(secrets?: Iterable<Secret>);
    add({ value, name }: Secret): void;
    /** The same for a saved page, where a name could end up inside its markup. */
    html(html: string): string;
    text(text: string): string;
    /** A text cut short can end in the beginning of a value: "Expected "eyJhbGciOi…". */
    private withoutBeginnings;
}
/** Fields that name a file or hold an id of the tool's own. No text rule is for them. */
export declare const ownFields: ReadonlySet<string>;
/** The same data with `change` made to every text in it. Names of fields stay. */
export declare function everyText<T>(data: T, change: (text: string) => string, key?: string): T;
