import { type Command } from "./args.js";
/** The commands for a player that is already there. */
export declare const updateCommand: Command;
export declare const searchCommand: Command;
export declare function update(typed: string[]): number;
export declare function search(typed: string[]): number;
