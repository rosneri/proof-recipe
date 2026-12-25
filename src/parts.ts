import type { TestInfo } from "@playwright/test";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { seal, sealedName, sealingKey, type Known } from "./sealed.js";
import type { ProofRecord } from "./types.js";

/**
 * Where a proof's files go while it is being recorded. With the reporter in the run they go
 * straight into the run's own folder, so another run can't wipe them and a crash can't lose them.
 * Without it (a shard that only writes a blob report) they are Playwright attachments.
 */

/** The attachment, or file, the record is written to. */
export const recordName = "proof.json";

/** Set by the reporter for the workers it starts. */
export const partsFolder = "PROOF_PARTS";

export function partsOf(folder: string, testId: string, retry: number): string {
  return join(folder, `${testId}-${retry}`);
}

export class Parts {
  private readonly folder: string | undefined;

  constructor(private readonly testInfo: TestInfo) {
    const root: string | undefined = process.env[partsFolder];
    if (!root) return;
    this.folder = partsOf(root, testInfo.testId, testInfo.retry);
    mkdirSync(this.folder, { recursive: true });
  }

  path(name: string): string {
    return this.folder ? join(this.folder, name) : this.testInfo.outputPath(name);
  }

  /** Hands over a file written at `path(name)`. */
  async keep(name: string, contentType: string): Promise<void> {
    if (!this.folder) await this.testInfo.attach(name, { path: this.path(name), contentType });
  }

  /** Writes down everything so far, so a proof that is cut off keeps what it had. */
  soFar(record: ProofRecord): void {
    if (!this.folder) return;
    const path: string = join(this.folder, recordName);
    writeFileSync(`${path}.new`, JSON.stringify(record));
    renameSync(`${path}.new`, path);
  }

  /** Tells the reporter which values must not be in the player. Without its key they are told to nobody. */
  known(all: Known[]): void {
    const key: string | undefined = process.env[sealingKey];
    if (this.folder && key) writeFileSync(join(this.folder, sealedName), seal(all, key));
  }

  /** There is no proof after all. */
  drop(): void {
    if (this.folder) rmSync(this.folder, { recursive: true, force: true });
  }

  async done(record: ProofRecord): Promise<void> {
    if (this.folder) this.soFar(record);
    else await this.testInfo.attach(recordName, { body: JSON.stringify(record), contentType: "application/json" });
  }
}
