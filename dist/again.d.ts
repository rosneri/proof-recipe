import type { TestCase } from "@playwright/test/reporter";
/** The command that records one proof again. */
/** Set by the command: how it was called, without the flows and --grep. */
export declare const calledAs = "PROOF_COMMAND";
export interface Around {
    file: string;
    flow: string;
    configFile?: string | undefined;
    /** Every project of the config. */
    projects?: {
        name: string;
        testDir: string;
    }[];
}
export declare function commandOf(test: TestCase, { file, flow, configFile, projects }: Around): string;
