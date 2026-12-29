import { basename, dirname, join, relative, resolve } from "node:path";
import { artifactOf } from "../artifact.js";
import { contentsOf, isUnsafe, unsearched } from "../contents.js";
import { writeWhole } from "../media.js";
import { exits, Mistake } from "../mistake.js";
import { lookedOver, playerPage } from "../update.js";
import { readArgs } from "./args.js";
import { configFlag, newestRun, runsFolder } from "./runs.js";
export const artifactCommand = {
    name: "artifact",
    usage: "[<player>] [options]",
    says: "Makes one HTML file with everything inside, recordings too, to publish as a claude.ai artifact. Without a player, it takes the newest run.",
    flags: [
        { name: "flow", takes: "<name>", says: "Only this proof: its title, its flow, its variation, or a part of one" },
        { name: "out", takes: "<file>", says: "Where the page goes; artifact.html in the player's folder when left out" },
        configFlag,
    ],
    examples: ["proof-recipe artifact", 'proof-recipe artifact path/to/player --flow "pay with a card" --out checkout.html'],
};
export function artifact(typed) {
    const { names, flags } = readArgs(typed, artifactCommand);
    if (names.length > 1)
        throw new Mistake(`One player at a time, not ${names.length}. To take one proof of it, use --flow.`);
    const config = flags.get("config")?.at(-1);
    const found = names[0] ?? newestRun(config);
    if (found === undefined)
        throw new Mistake(`There is no run in ${relative(process.cwd(), runsFolder(config)) || "."} yet. Say which player: proof-recipe artifact path/to/player`);
    const page = playerPage(found);
    const name = basename(page) === "index.html" ? "artifact.html" : `${basename(page).replace(/\.html?$/i, "")}.artifact.html`;
    const out = resolve(flags.get("out")?.at(-1) ?? join(dirname(page), name));
    if (out === page)
        throw new Mistake("--out is the player itself. Give another file.");
    const run = lookedOver(page);
    const made = artifactOf(page, { run, ...(flags.has("flow") && { only: flags.get("flow").at(-1) }) });
    const taken = made.player.run;
    // A page that is made to be published is not made with a secret in it.
    if (isUnsafe(taken)) {
        process.stderr.write(`✕ Not safe to send, so no page was made. ${contentsOf(taken).bad.join(" ")}\n`);
        return exits.unsafe;
    }
    writeWhole(out, made.html);
    process.stdout.write(`One page with everything inside (${(Buffer.byteLength(made.html) / 1024 / 1024).toFixed(1)} MB): ${out}\n`);
    if (made.missing.length > 0)
        process.stdout.write(`! ${made.missing.length} picture${made.missing.length === 1 ? " or saved page is" : "s or saved pages are"} not in the player or beside it, so the page does without.\n`);
    if (unsearched(taken.flows).length > 0)
        process.stdout.write(`! ${run.unfinished ? "The run was cut off, so nobody" : "Nobody"} searched the recordings for the run's own secrets. Watch them before you publish.\n`);
    return exits.proved;
}
