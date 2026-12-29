import { artifact, artifactCommand } from "./artifact.js";
import { didYouMean, exits, Mistake } from "../mistake.js";
import { madeWith } from "../made.js";
import { helpOf, type Command } from "./args.js";
import { clean, cleanCommand, runs, runsCommand } from "./clean.js";
import { exportCommand, exportPlayer } from "./export.js";
import { init, initCommand } from "./init.js";
import { search, searchCommand, update, updateCommand } from "./players.js";
import { post, postCommand, pr, prCommand } from "./pr.js";
import { prove, proveCommand, type Around } from "./prove.js";

type Run = (typed: string[], around?: Around) => number | Promise<number>;

const all: { command: Command; run: Run }[] = [
  { command: initCommand, run: init },
  { command: proveCommand, run: prove },
  { command: updateCommand, run: update },
  { command: exportCommand, run: exportPlayer },
  { command: artifactCommand, run: artifact },
  { command: prCommand, run: pr },
  { command: postCommand, run: post },
  { command: searchCommand, run: search },
  { command: runsCommand, run: runs },
  { command: cleanCommand, run: clean },
];

export const commands: Command[] = all.map((each) => each.command);

/** What each way of ending means. */
export const endings: [number, string][] = [
  [exits.proved, "everything asked for was done, and every proof held"],
  [exits.failed, "a proof failed or did not run"],
  [exits.mistake, "something is typed or set wrong; nothing was recorded"],
  [exits.unsafe, "a secret was found: don't send the player"],
  [exits.noBrowser, "there is no browser to record with"],
  [exits.noApp, "the app doesn't answer"],
  [130, "it was stopped with Ctrl+C"],
];

function help(): string {
  const wide: number = Math.max(...commands.map((each) => each.name.length));
  return [
    "proof-recipe <command> [options]",
    "",
    "Records a user flow in a real browser and makes one page of it that you can watch and send.",
    "",
    ...commands.map((each) => `  ${each.name.padEnd(wide)}  ${each.says.split(/(?<=\.) /)[0]!}`),
    "",
    "proof-recipe <command> --help tells more about one.",
    "",
    "How it ends:",
    ...endings.map(([code, means]) => `  ${code}  ${means}`),
    "",
  ].join("\n");
}

/** Runs one command, and gives how the program should end. */
export async function main(typed: string[], around: Around = {}): Promise<number> {
  const [name, ...rest] = typed;
  try {
    if (name === undefined || name === "help" || name === "--help" || name === "-h") {
      const about = all.find((each) => each.command.name === rest[0]);
      process.stdout.write(about ? helpOf(about.command) : help());
      return name === undefined ? exits.mistake : exits.proved;
    }
    if (name === "--version" || name === "-v") {
      process.stdout.write(`${madeWith}\n`);
      return exits.proved;
    }
    const chosen = all.find((each) => each.command.name === name);
    if (!chosen) throw new Mistake(`There is no command ${name}.${didYouMean(name, commands.map((each) => each.name))} There are: ${commands.map((each) => each.name).join(", ")}.`);
    const own: string[] = rest.includes("--") && rest[0] !== "--" ? rest.slice(0, rest.indexOf("--")) : rest;
    if (own.includes("--help") || own.includes("-h")) {
      process.stdout.write(helpOf(chosen.command));
      return exits.proved;
    }
    return await chosen.run(rest, around);
  } catch (error) {
    if (!(error instanceof Mistake)) throw error;
    process.stderr.write(`${error.message}\n`);
    return error.exit;
  }
}
