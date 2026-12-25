import { existsSync, realpathSync, rmSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { isUnsafe, megabytes } from "../contents.js";
import { exits, Mistake } from "../mistake.js";
import { counted, headlinesOf, runFails } from "../result.js";
import { isGoing, runsIn, weightOf, type KeptRun } from "../runs.js";
import { readArgs, type Command } from "./args.js";
import { configFlag, runsFolder } from "./runs.js";

/** The runs on this machine: which there are, and taking old ones away. */

export const runsCommand: Command = {
  name: "runs",
  usage: "",
  says: "Lists the runs on this machine, the newest first, with what each came to.",
  flags: [configFlag],
  examples: ["proof-recipe runs"],
};

/** Runs that are kept when nobody says how many. */
const usual = 10;

export const cleanCommand: Command = {
  name: "clean",
  usage: "[<run>…] [options]",
  says: `Removes old runs, or those you name. It first shows what would go, and removes it only with --yes. Without a choice it keeps the newest ${usual}. What updates of a run put aside goes with it.`,
  flags: [
    { name: "keep", takes: "<number>", says: "Keep this many of the newest runs" },
    { name: "older-than", takes: "<days>", says: "Only runs from more than this many days ago" },
    { name: "yes", says: "Remove them. They can't be brought back" },
    configFlag,
  ],
  examples: ["proof-recipe clean", "proof-recipe clean --keep 3 --yes", "proof-recipe clean --older-than 30 --yes", "proof-recipe clean 2026-01-03-0905-local-checkout --yes"],
};

const minute = 60_000;
const day: number = 24 * 60 * minute;

/** "just now", "3 hours ago", "12 days ago". */
export function agoText(startedAt: string, now: number = Date.now()): string {
  const past: number = Math.max(0, now - Date.parse(startedAt));
  const said = (many: number, one: string): string => `${many} ${one}${many === 1 ? "" : "s"} ago`;
  if (past < minute) return "just now";
  if (past < 60 * minute) return said(Math.floor(past / minute), "minute");
  if (past < day) return said(Math.floor(past / (60 * minute)), "hour");
  return said(Math.floor(past / day), "day");
}

/** All that a run takes: its folder, and what updates of it put aside. */
function foldersOf({ folder }: KeptRun): string[] {
  return [folder, `${folder}.replaced`].filter((path) => existsSync(path));
}

function weight(run: KeptRun): number {
  return foldersOf(run).reduce((total, folder) => total + weightOf(folder), 0);
}

/** Lines that stand under each other, the last column as long as it is. */
function table(rows: string[][]): string {
  const wide: number[] = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
  return rows.map((row) => `  ${row.map((cell, column) => (column === row.length - 1 ? cell : cell.padEnd(wide[column]!))).join("  ")}\n`).join("");
}

function rowOf(each: KeptRun): string[] {
  const { run, folder } = each;
  const { now, kept } = headlinesOf(run);
  const sign: string = run.unfinished || runFails(run.flows) ? "✕" : "✓";
  const titles: string[] = run.title ? [run.title] : counted(run.flows).map((flow) => flow.scenario?.group ?? flow.title);
  const [first = "", ...more] = [...new Set(titles)];
  return [sign, basename(folder), agoText(run.startedAt), megabytes(weight(each)), `${now}${kept ? `, from earlier runs: ${kept}` : ""}${isGoing(folder) ? ", still going" : run.unfinished ? ", not finished" : ""}${isUnsafe(run) ? ", not safe to send" : ""}`, `${first}${more.length > 0 ? ` and ${more.length} more` : ""}`];
}

/** A run by its folder's name, or by a path. A path is that folder and no other of the same name. */
function isCalled({ folder }: KeptRun, name: string): boolean {
  if (!name.includes("/") && !name.includes(sep)) return basename(folder) === name;
  const real = (path: string): string => (existsSync(dirname(path)) ? join(realpathSync(dirname(path)), basename(path)) : path);
  return real(resolve(name)) === real(folder);
}

function allRuns(folder: string): KeptRun[] {
  const all: KeptRun[] = runsIn(folder);
  process.stdout.write(all.length === 0 ? `There are no runs in ${relative(process.cwd(), folder) || "."}.\n` : `${all.length} ${all.length === 1 ? "run" : "runs"} in ${relative(process.cwd(), folder) || "."}, ${megabytes(all.reduce((total, each) => total + weight(each), 0))}\n`);
  return all;
}

export function runs(typed: string[]): number {
  const { names, flags } = readArgs(typed, runsCommand);
  if (names.length > 0) throw new Mistake(`proof-recipe runs takes no names, and there is ${names.join(" ")}.`);
  const all: KeptRun[] = allRuns(runsFolder(flags.get("config")?.at(-1)));
  if (all.length > 0) process.stdout.write(table(all.map(rowOf)));
  return exits.proved;
}

function numberOf(flag: string, asked: string): number {
  if (!/^\d+$/.test(asked)) throw new Mistake(`--${flag} is a whole number, such as ${usual}, not "${asked}".`);
  return Number(asked);
}

export function clean(typed: string[]): number {
  const { names, flags } = readArgs(typed, cleanCommand);
  const keep: string | undefined = flags.get("keep")?.at(-1);
  const older: string | undefined = flags.get("older-than")?.at(-1);
  if (names.length > 0 && (keep !== undefined || older !== undefined)) throw new Mistake("Name the runs to remove, or say how many to keep. Not both.");
  const newest: number = keep === undefined ? (older === undefined ? usual : 0) : numberOf("keep", keep);
  const days: number = older === undefined ? 0 : numberOf("older-than", older);
  const home: string = runsFolder(flags.get("config")?.at(-1));
  const all: KeptRun[] = allRuns(home);
  for (const name of names) {
    const one: KeptRun | undefined = all.find((each) => isCalled(each, name));
    if (!one) throw new Mistake(/[\\/]/.test(name) && existsSync(name) ? `${name} is not one of the runs in ${relative(process.cwd(), home) || "."}, and only those are removed.` : `There is no run ${name}. See: proof-recipe runs`);
    if (isGoing(one.folder)) throw new Mistake(`${basename(one.folder)} is still going. Stop it first, or wait until it has ended.`);
  }
  // One that has not finished may be running now, maybe on another machine. It goes by its name, or when it is a day old.
  const goes = (each: KeptRun, place: number): boolean => {
    if (names.length > 0) return names.some((name) => isCalled(each, name));
    const age: number = Date.now() - Date.parse(each.run.startedAt);
    return place >= newest && age >= days * day && !isGoing(each.folder) && !(each.run.unfinished && age < day);
  };
  const going: KeptRun[] = all.filter(goes);
  if (going.length === 0) {
    process.stdout.write("Nothing to remove.\n");
    return exits.proved;
  }
  const total: string = megabytes(going.reduce((sum, each) => sum + weight(each), 0));
  const which: string = going.length === 1 ? "1 run" : `${going.length} runs`;
  const isSure: boolean = flags.has("yes");
  process.stdout.write(`${isSure ? "Removing" : "Would remove"} ${which}, ${total}:\n${table(going.map(rowOf))}`);
  if (!isSure) {
    process.stdout.write(`Nothing is removed yet. To remove ${going.length === 1 ? "it" : "them"}: proof-recipe clean ${[...typed.map((word) => (/\s/.test(word) ? `"${word}"` : word)), "--yes"].join(" ")}\n`);
    return exits.proved;
  }
  const left: string[] = going.flatMap(foldersOf).flatMap((folder) => {
    try {
      rmSync(folder, { recursive: true, force: true });
      return [];
    } catch (error) {
      return [`Not removed, or not all of it: ${relative(process.cwd(), folder)} (${(error as NodeJS.ErrnoException).code ?? String(error)})`];
    }
  });
  process.stdout.write(left.length === 0 ? `Removed ${which}.\n` : `${left.join("\n")}\n${going.length > left.length ? "The others are removed.\n" : ""}`);
  return left.length === 0 ? exits.proved : exits.mistake;
}
