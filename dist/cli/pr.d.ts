import { type Command } from "./args.js";
export declare const prCommand: Command;
export declare const postCommand: Command;
export declare function pr(typed: string[]): Promise<number>;
export declare function post(typed: string[]): number;
