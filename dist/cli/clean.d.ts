import { type Command } from "./args.js";
/** The runs on this machine: which there are, and taking old ones away. */
export declare const runsCommand: Command;
export declare const cleanCommand: Command;
/** "just now", "3 hours ago", "12 days ago". */
export declare function agoText(startedAt: string, now?: number): string;
export declare function runs(typed: string[]): number;
export declare function clean(typed: string[]): number;
