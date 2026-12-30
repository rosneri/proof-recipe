import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { beforeOf } from "./changes.js";
import { filmsOf, picturesOf } from "./media.js";
import { Mistake } from "./mistake.js";
import { named, noneNamed } from "./named.js";
import { dataOf } from "./pictures.js";
import { pageOf } from "./player.js";
import { counted } from "./result.js";
import { playerPage, readFrom } from "./update.js";
/**
 * A player as one page that needs nothing beside it: for an artifact, or any place that takes a single
 * HTML file and nothing else. The recordings are inside it as base64.
 */
/** The most bytes a page may be to be published as a claude.ai artifact. */
export const mostInArtifact = 16 * 1024 * 1024;
function megabytes(bytes) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
/** The proofs asked for, each with its recording of the version before when the player has one. */
function chosen(flows, only) {
    const latest = counted(flows);
    const meant = named(latest, only);
    if (meant.length === 0)
        throw new Mistake(noneNamed(latest, only));
    const before = new Set(meant.map((flow) => beforeOf(flows, flow)));
    return flows.filter((flow) => meant.includes(flow) || before.has(flow));
}
/** Makes the page from the player at `path` (its folder, or its page). `only` takes the proofs of that name. */
export function artifactOf(path, { only, run, most = mostInArtifact } = {}) {
    const page = playerPage(path);
    const folder = dirname(page);
    // A player that came alone may have been saved anywhere: what lies around it is not its own.
    const hasFolder = basename(page) === "index.html";
    const inside = readFrom(page);
    // A run that was looked over for secrets says more than the one in the file.
    const told = run ?? inside.run;
    const flows = only === undefined ? told.flows : chosen(told.flows, only);
    const beside = (file) => (hasFolder && existsSync(join(folder, file)) ? readFileSync(join(folder, file)) : undefined);
    const missing = [];
    const media = filmsOf(flows).map((file) => {
        const base64 = inside.media.find((each) => each.file === file)?.base64 ?? beside(file)?.toString("base64");
        if (base64 === undefined)
            throw new Mistake(`The recording ${file} is neither in the player nor beside it. Give the run's whole folder.`);
        return { file, base64 };
    });
    const pictures = picturesOf(flows).flatMap((file) => {
        const known = inside.pictures.find((each) => each.file === file);
        if (known)
            return [known];
        const found = beside(file);
        if (!found)
            missing.push(file);
        return found ? [{ file, data: `${dataOf(file)}${found.toString("base64")}` }] : [];
    });
    const saved = new Set(flows.flatMap((flow) => flow.events.flatMap((event) => (event.html === undefined ? [] : [event.html]))));
    const pages = [...saved].flatMap((file) => {
        const html = inside.pages.find((each) => each.file === file)?.html ?? beside(file)?.toString("utf8");
        if (html === undefined)
            missing.push(file);
        return html === undefined ? [] : [{ file, html }];
    });
    const player = { run: { ...told, flows }, media, pictures, pages, ...(inside.theme !== undefined && { theme: inside.theme }) };
    // The page says how large it is.
    player.run.bytes = Buffer.byteLength(pageOf(player));
    const html = pageOf(player);
    const size = Buffer.byteLength(html);
    if (size > most) {
        const names = counted(flows).map((flow) => `"${flow.title}"`).join(", ");
        throw new Mistake(`As one page this is ${megabytes(size)}, and an artifact takes ${megabytes(most)}. Take fewer proofs with --flow. The proofs are: ${names}.`);
    }
    return { html, player, missing };
}
