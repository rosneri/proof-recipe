import { existsSync, readdirSync, readFileSync, statSync, type Dirent } from "node:fs";
import { basename, join } from "node:path";
import { isAlive } from "./alive.js";
import { Mistake } from "./mistake.js";
import type { ProofRun } from "./types.js";

/** A run that is on this machine. */
export interface KeptRun {
  folder: string;
  run: ProofRun;
}

/** Stands in a run's folder while the run is going, with the number of its process. */
export const goingFile = ".running";
/** How often a run says that it is still there, in milliseconds. */
export const goingEvery = 30_000;

/** Whether the run is still being made, on this machine. */
export function isGoing(folder: string): boolean {
  try {
    const path: string = join(folder, goingFile);
    // The number of a process that was killed can be another's by now, so the run also has to have touched it lately.
    return Date.now() - statSync(path).mtimeMs < 3 * goingEvery && isAlive(Number(readFileSync(path, "utf8")));
  } catch {
    return false;
  }
}

/** Another program may call a file of its own run.json too. */
function isRun(data: unknown): data is ProofRun {
  const { startedAt, flows } = (data ?? {}) as Partial<ProofRun>;
  return typeof startedAt === "string" && !Number.isNaN(Date.parse(startedAt)) && Array.isArray(flows) && flows.every((flow) => typeof flow?.title === "string" && Array.isArray(flow.events));
}

/** The runs in a folder of runs, the newest first. An export writes into its run, so when a folder was last written to says nothing. */
export function runsIn(folder: string): KeptRun[] {
  if (!existsSync(folder)) return [];
  if (!statSync(folder).isDirectory()) throw new Mistake(`The runs should be in ${folder}, and that is a file.`);
  return readdirSync(folder)
    .map((name) => join(folder, name))
    .flatMap((path) => {
      try {
        const run: unknown = JSON.parse(readFileSync(join(path, "run.json"), "utf8"));
        return isRun(run) ? [{ folder: path, run }] : [];
      } catch {
        // Not a run, or one that never got so far as to write what it is.
        return [];
      }
    })
    .sort((a, b) => b.run.startedAt.localeCompare(a.run.startedAt));
}

/** The name of the newest run's folder in a folder of runs. Names alone don't say it: they were made otherwise once. */
export function newestIn(folder: string): string | undefined {
  const newest: KeptRun | undefined = runsIn(folder)[0];
  return newest && basename(newest.folder);
}

/** What a folder takes on the disk, in bytes, as far as it may be read. */
export function weightOf(folder: string): number {
  let inside: Dirent[];
  try {
    inside = readdirSync(folder, { withFileTypes: true });
  } catch {
    return 0;
  }
  return inside.reduce((total, each) => {
    const path: string = join(folder, each.name);
    return total + (each.isDirectory() ? weightOf(path) : each.isFile() ? statSync(path).size : 0);
  }, 0);
}
