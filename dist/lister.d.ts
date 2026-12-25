import type { FullConfig, Reporter } from "@playwright/test/reporter";
/** Tells the command what a config really says, as Playwright reads it: its projects, their folders and addresses. */
export interface Listed {
    /** Playwright starts the app itself. */
    startsApp: boolean;
    /** Something of the config's own runs before the tests, and may start it. */
    setsUp?: true;
    projects: {
        name: string;
        folder: string;
        address?: string; /** The browser goes another way than this process does. */
        byProxy?: true;
        matches: Pattern[];
        ignores: Pattern[];
    }[];
}
/** What a config says about file names: a pattern, or a glob. */
export type Pattern = {
    source: string;
    flags: string;
} | string;
/** The variable that names the file it is written to. */
export declare const listedFile = "PROOF_LISTED";
export default class Lister implements Reporter {
    onBegin(config: FullConfig): void;
    printsToStdio(): boolean;
}
