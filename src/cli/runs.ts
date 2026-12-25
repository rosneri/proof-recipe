import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { ProofRun } from "../types.js";
import { configFrom } from "./home.js";

/** Where runs go: what PROOF_OUT says, or else beside the config. */
export function runsFolder(): string {
  if (process.env.PROOF_OUT) return resolve(process.env.PROOF_OUT);
  try {
    return join(dirname(configFrom(process.cwd())), "out");
  } catch {
    return resolve("out");
  }
}

/** A run that is on this machine. */
export interface KeptRun {
  folder: string;
  run: ProofRun;
}

/** The runs in a folder of runs, the newest first. An export writes into its run, so when a folder was last written to says nothing. */
export function runsIn(folder: string): KeptRun[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .map((name) => join(folder, name))
    .flatMap((path) => {
      try {
        return [{ folder: path, run: JSON.parse(readFileSync(join(path, "run.json"), "utf8")) as ProofRun }];
      } catch {
        // Not a run, or one that never got so far as to write what it is.
        return [];
      }
    })
    .sort((a, b) => b.run.startedAt.localeCompare(a.run.startedAt));
}

/** The folder of the newest run, when there is one. */
export function newestRun(): string | undefined {
  return runsIn(runsFolder())[0]?.folder;
}
