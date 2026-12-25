/** One option of a command. Its help, its reading and the reference all come from here. */
export interface Flag {
    name: string;
    short?: string;
    /** What its value is, for one that takes a value: "<address>". */
    takes?: string;
    /** Can be given more than once. */
    many?: true;
    says: string;
    /** The variable that sets the same. */
    env?: string;
    /** Works, and is not listed. */
    old?: true;
}
export interface Command {
    name: string;
    /** What comes after its name. */
    usage: string;
    says: string;
    flags: Flag[];
    examples: string[];
    /** What else to know, as lines. */
    more?: string[];
}
export interface Given {
    /** What isn't an option, in order. */
    names: string[];
    flags: Map<string, string[]>;
    /** Playwright's own, as they were written. */
    passed: string[];
}
/** Reads what was typed after a command's name. Of an option given twice, the last counts. With `playwright`, Playwright's own options may be among it. */
export declare function readArgs(typed: string[], { name: command, flags }: Command, playwright?: boolean): Given;
export declare function helpOf({ name, usage, says, flags, examples, more }: Command): string;
