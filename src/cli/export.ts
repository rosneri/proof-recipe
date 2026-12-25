import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import type { Browser } from "@playwright/test";
import { openBrowser } from "../browser.js";
import { exportRun } from "../export.js";
import { exits, Mistake } from "../mistake.js";
import type { ProofRun } from "../types.js";
import { playerFolder, runIn } from "../update.js";
import { readArgs, type Command } from "./args.js";
import { configFrom } from "./home.js";

export const exportCommand: Command = {
  name: "export",
  usage: "[<player>] [options]",
  says: "Makes a video of each proof of a player, with its story drawn on. Without a player, it takes the newest run.",
  flags: [
    { name: "flow", takes: "<name>", says: "Only this proof: its title, its flow, its variation, or a part of one" },
    { name: "failed", says: "Only the proofs that are not proved" },
    { name: "size", takes: "<width>x<height>", says: "The size of the video; 1920x1080 when left out" },
    { name: "fps", takes: "<number>", says: "Pictures a second, 1 to 60; 25 when left out" },
    { name: "no-panel", says: "Leave the steps at the side out" },
    { name: "no-hold", says: "Don't stand still at checks and clicks" },
    { name: "no-slow", says: "The old name of --no-hold", old: true },
  ],
  examples: ["proof-recipe export", 'proof-recipe export path/to/player --flow "pay with a card" --size 1280x720'],
};

/** The newest run in a folder of runs. An export writes into its run, so when a folder was last written to says nothing. */
function newest(folder: string): string | undefined {
  if (!existsSync(folder)) return undefined;
  return readdirSync(folder)
    .map((name) => join(folder, name))
    .filter((path) => existsSync(join(path, "run.json")))
    .map((path) => ({ path, at: (JSON.parse(readFileSync(join(path, "run.json"), "utf8")) as ProofRun).startedAt }))
    .sort((a, b) => b.at.localeCompare(a.at))[0]?.path;
}

/** Where runs go: what PROOF_OUT says, or else beside the config. */
export function runsFolder(): string {
  if (process.env.PROOF_OUT) return resolve(process.env.PROOF_OUT);
  try {
    return join(dirname(configFrom(process.cwd())), "out");
  } catch {
    return resolve("out");
  }
}

function sizeOf(asked: string): { width: number; height: number } {
  const [, width, height] = (/^(\d+)[x×](\d+)$/i.exec(asked) ?? []).map(Number);
  const fits = (value: number | undefined): value is number => value !== undefined && value % 2 === 0 && value >= 240 && value <= 3840;
  if (!fits(width) || !fits(height)) throw new Mistake(`--size is a width and a height in even pixels from 240 to 3840, such as 1280x720, not "${asked}".`);
  return { width, height };
}

function fpsOf(asked: string): number {
  const fps = Number(asked);
  if (!(fps >= 1 && fps <= 60)) throw new Mistake(`--fps is a number from 1 to 60, such as 25, not "${asked}".`);
  return fps;
}

export async function exportPlayer(typed: string[]): Promise<number> {
  const { names, flags } = readArgs(typed, exportCommand);
  if (names.length > 1) throw new Mistake(`One player at a time, not ${names.length}. To export one proof of it, use --flow.`);
  const size = sizeOf(flags.get("size")?.[0] ?? "1920x1080");
  const fps: number = fpsOf(flags.get("fps")?.[0] ?? "25");
  const folder: string | undefined = names[0] === undefined ? newest(runsFolder()) : playerFolder(names[0]);
  if (folder === undefined) throw new Mistake(`There is no run in ${relative(process.cwd(), runsFolder()) || "."} yet. Say which player: proof-recipe export path/to/player`);
  const run: ProofRun = runIn(folder);

  let browser: Browser;
  try {
    browser = await openBrowser();
  } catch (error) {
    throw new Mistake(`No browser could be started to make the video with. Install one with: npx playwright install chromium\n${String(error).split("\n")[0]}`, exits.noBrowser);
  }
  try {
    const written: string[] = await exportRun(browser, folder, run, {
      ...(flags.has("flow") && { only: flags.get("flow")![0]! }),
      failed: flags.has("failed"),
      panel: !flags.has("no-panel"),
      hold: !flags.has("no-hold") && !flags.has("no-slow"),
      ...size,
      fps,
      log: (line) => process.stdout.write(`${line}\n`),
    });
    if (written.length === 0) {
      process.stderr.write(flags.has("failed") ? "Every proof is proved, so there is nothing to export with --failed.\n" : "No proof here has a recording, so nothing was exported.\n");
      return flags.has("failed") ? exits.proved : exits.mistake;
    }
    process.stdout.write(`Exported ${written.length} video${written.length === 1 ? "" : "s"} to ${join(folder, "videos")}\n`);
    return exits.proved;
  } finally {
    await browser.close();
  }
}
