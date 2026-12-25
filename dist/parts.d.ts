import type { TestInfo } from "@playwright/test";
import { type Known } from "./sealed.js";
import type { ProofRecord } from "./types.js";
/**
 * Where a proof's files go while it is being recorded. With the reporter in the run they go
 * straight into the run's own folder, so another run can't wipe them and a crash can't lose them.
 * Without it (a shard that only writes a blob report) they are Playwright attachments.
 */
/** The attachment, or file, the record is written to. */
export declare const recordName = "proof.json";
/** Set by the reporter for the workers it starts. */
export declare const partsFolder = "PROOF_PARTS";
export declare function partsOf(folder: string, testId: string, retry: number): string;
export declare class Parts {
    private readonly testInfo;
    private readonly folder;
    constructor(testInfo: TestInfo);
    path(name: string): string;
    /** Hands over a file written at `path(name)`. */
    keep(name: string, contentType: string): Promise<void>;
    /** Writes down everything so far, so a proof that is cut off keeps what it had. */
    soFar(record: ProofRecord): void;
    /** Tells the reporter which values must not be in the player. Without its key they are told to nobody. */
    known(all: Known[]): void;
    /** There is no proof after all. */
    drop(): void;
    done(record: ProofRecord): Promise<void>;
}
