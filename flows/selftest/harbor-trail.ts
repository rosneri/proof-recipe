import { existsSync, readFileSync } from "node:fs";
import type { ReadTrail, ServerRow } from "../../src/types";

/** Reads what Harbor wrote down about its own work, the way a real trail source asks an app. */
export const readTrail: ReadTrail = async ({ from, until }) => {
  const log: string | undefined = process.env.HARBOR_LOG;
  if (!log || !existsSync(log)) return [];
  return readFileSync(log, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as ServerRow)
    .filter((row) => row.at >= from && row.at <= until);
};
