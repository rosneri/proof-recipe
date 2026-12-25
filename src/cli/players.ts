import { contentsText, isUnsafe } from "../contents.js";
import { exits, Mistake } from "../mistake.js";
import { describeUpdate, lookedOver, updateProofs } from "../update.js";
import { readArgs, type Command } from "./args.js";

/** The commands for a player that is already there. */

export const updateCommand: Command = {
  name: "update",
  usage: "<player> [<run>] [options]",
  says: "Puts the proofs of a run into a player you have, or takes proofs out of it. The rest stays as it is.",
  flags: [{ name: "keep-before", says: "Keep the recordings that are replaced beside the new ones as before, to compare with" }, { name: "remove", takes: "<proof>", many: true, says: "Take this proof out: its title, flow, variation or flow/variation; can be given again" }],
  examples: ["proof-recipe update path/to/player proof/out/2026-01-03-0905-local-checkout", 'proof-recipe update path/to/player --remove "pay with a card"'],
};

export const searchCommand: Command = {
  name: "search",
  usage: "<player>",
  says: "Says what a player carries: who was signed in, what was masked, and whether something looks like a secret.",
  flags: [],
  examples: ["proof-recipe search path/to/player"],
};

export function update(typed: string[]): number {
  const { names, flags } = readArgs(typed, updateCommand);
  const [target, from, ...more] = names;
  if (target === undefined || more.length > 0) throw new Mistake(`Say which player, and which run to take proofs from: proof-recipe update ${updateCommand.usage}`);
  const done = updateProofs(target, { ...(from !== undefined && { from }), ...(flags.has("keep-before") && { keepBefore: true }), ...(flags.has("remove") && { remove: flags.get("remove")! }) });
  process.stdout.write(describeUpdate(done));
  return done.unsafe ? exits.unsafe : exits.proved;
}

export function search(typed: string[]): number {
  const { names } = readArgs(typed, searchCommand);
  const [target, ...more] = names;
  if (target === undefined || more.length > 0) throw new Mistake("Say which player: proof-recipe search path/to/player");
  const run = lookedOver(target);
  process.stdout.write(`${contentsText(run)}\n`);
  return isUnsafe(run) ? exits.unsafe : exits.proved;
}
