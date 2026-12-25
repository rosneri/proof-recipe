import type { Flag } from "./args.js";
/** For the commands that take a run by themselves. */
export declare const configFlag: Flag;
/** What the reporter is told about `out` in a config: a text, or undefined for what only a run can work out. */
export declare function outsIn(source: string): (string | undefined)[];
/** Where runs go: where the config or PROOF_OUT says, or else beside the config. */
export declare function runsFolder(asked?: string): string;
/** The folder of the newest run, when there is one. */
export declare function newestRun(config?: string): string | undefined;
