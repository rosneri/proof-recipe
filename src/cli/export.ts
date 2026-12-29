import { statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import type { Browser } from "@playwright/test";
import { openBrowser } from "../browser.js";
import { exportRun } from "../export.js";
import { contentsOf, isUnsafe, unsearched } from "../contents.js";
import { named } from "../named.js";
import { exits, Mistake } from "../mistake.js";
import { counted } from "../result.js";
import type { ProofRun } from "../types.js";
import { lookedOver, playerPage } from "../update.js";
import { readArgs, type Command } from "./args.js";
import { configFlag, newestRun, runsFolder } from "./runs.js";

export const exportCommand: Command = {
  name: "export",
  usage: "[<player>] [options]",
  says: "Makes a video (MP4) of each proof of a player, with its story drawn on. Without a player, it takes the newest run.",
  flags: [
    { name: "flow", takes: "<name>", says: "Only this proof: its title, its flow, its variation, or a part of one" },
    { name: "failed", says: "Only the proofs that are not proved" },
    { name: "cut", says: "Only the seconds around each check, for a place that takes small files" },
    { name: "max", takes: "<MB>", says: "The most megabytes a video may take, such as 10 for GitHub: one that takes more is made less sharp" },
    { name: "size", takes: "<width>x<height>", says: "The size of the video; 1920x1080 when left out" },
    { name: "fps", takes: "<number>", says: "Pictures a second, 1 to 60; 25 when left out" },
    configFlag,
    { name: "no-layout", says: "The recording of the app alone: no card, steps, captions, timeline or stops" },
    { name: "pause", takes: "<seconds>", says: "How long the video stands on each check, up to 10; 1.5 when left out; a check with its own pause keeps it" },
    { name: "minimal", says: "Only the recording and the caption of each check" },
    { name: "no-panel", says: "Leave the steps at the side out" },
    { name: "no-hold", says: "Don't stand still at checks and clicks" },
    { name: "no-slow", says: "The old name of --no-hold", old: true },
  ],
  examples: ["proof-recipe export", 'proof-recipe export path/to/player --flow "pay with a card" --size 1280x720'],
};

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

function pauseOf(asked: string): number {
  const seconds = Number(asked);
  if (!(seconds >= 0 && seconds <= 10)) throw new Mistake(`--pause is a number of seconds from 0 to 10, such as 2, not "${asked}".`);
  return seconds;
}

function mostOf(asked: string): number {
  const megabytes = Number(asked);
  if (!(megabytes >= 1)) throw new Mistake(`--max is a number of megabytes from 1 up, such as 10, not "${asked}".`);
  return megabytes * 1_000_000;
}

export async function browserForVideos(): Promise<Browser> {
  try {
    return await openBrowser();
  } catch (error) {
    throw new Mistake(`No browser could be started to make the video with. Install one with: npx playwright install chromium\n${String(error).split("\n")[0]}`, exits.noBrowser);
  }
}

export async function exportPlayer(typed: string[]): Promise<number> {
  const { names, flags } = readArgs(typed, exportCommand);
  if (names.length > 1) throw new Mistake(`One player at a time, not ${names.length}. To export one proof of it, use --flow.`);
  const size = sizeOf(flags.get("size")?.[0] ?? "1920x1080");
  const fps: number = fpsOf(flags.get("fps")?.[0] ?? "25");
  const pause: number | undefined = flags.has("pause") ? pauseOf(flags.get("pause")![0]!) : undefined;
  const most: number | undefined = flags.has("max") ? mostOf(flags.get("max")![0]!) : undefined;
  const config: string | undefined = flags.get("config")?.at(-1);
  const player: string | undefined = names[0] === undefined ? newestRun(config) : playerPage(names[0]);
  if (player === undefined) throw new Mistake(`There is no run in ${relative(process.cwd(), runsFolder(config)) || "."} yet. Say which player: proof-recipe export path/to/player`);
  const run: ProofRun = lookedOver(player);
  const wanted = flags.has("flow") ? named(counted(run.flows), flags.get("flow")![0]!) : counted(run.flows);
  // A video shows what its recording shows.
  const unsafe: boolean = isUnsafe({ flows: wanted });
  const large: string[] = [];

  const browser: Browser = await browserForVideos();
  try {
    const written: string[] = await exportRun(browser, player, run, {
      ...(flags.has("flow") && { only: flags.get("flow")![0]! }),
      failed: flags.has("failed"),
      ...(most !== undefined && { most }),
      cut: flags.has("cut"),
      tooLarge: (file) => large.push(file),
      layout: !flags.has("no-layout"),
      ...(pause !== undefined && { pause }),
      minimal: flags.has("minimal"),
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
    process.stdout.write(`Exported ${written.length} video${written.length === 1 ? "" : "s"} to ${dirname(resolve(statSync(player).isFile() ? dirname(player) : player, written[0]!))}\n`);
    if (unsearched(wanted).length > 0) process.stdout.write(`! ${run.unfinished ? "The run was cut off, so nobody" : "Nobody"} searched it for the run's own secrets. Watch the ${written.length === 1 ? "video" : "videos"} before you send ${written.length === 1 ? "it" : "them"}.\n`);
    if (unsafe) process.stdout.write(`✕ Not safe to send: a secret of the run is in the player, and the ${written.length === 1 ? "video" : "videos"} may show it. ${contentsOf({ ...run, flows: wanted }).bad.join(" ")}\n`);
    return unsafe ? exits.unsafe : large.length > 0 ? exits.mistake : exits.proved;
  } finally {
    await browser.close();
  }
}
