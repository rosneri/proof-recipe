import { type Command } from "./args.js";
export declare const initCommand: Command;
/** package.json with one more script. Only that line is new: the rest keeps its look. */
export declare function withScript(text: string, name: string, command: string): string;
export declare function init(typed: string[]): Promise<number>;
