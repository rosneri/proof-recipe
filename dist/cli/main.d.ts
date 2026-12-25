import { type Command } from "./args.js";
import { type Around } from "./prove.js";
export declare const commands: Command[];
/** What each way of ending means. */
export declare const endings: [number, string][];
/** Runs one command, and gives how the program should end. */
export declare function main(typed: string[], around?: Around): Promise<number>;
