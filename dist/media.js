import { readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
/** A page with more recordings than this in it is slow to open, and some browsers refuse it. */
export const mostInlined = 150 * 1024 * 1024;
/** Every recording of these proofs, relative to the run folder. */
export function filmsOf(flows) {
    return [
        ...new Set(flows.flatMap((flow) => [
            ...(flow.video === undefined ? [] : [flow.video]),
            ...flow.extraVideos,
            ...(flow.clips ?? []).flatMap((clip) => (clip.file === undefined ? [] : [clip.file])),
        ])),
    ];
}
export function sizeOf(folder, files) {
    return files.reduce((total, file) => {
        try {
            return total + statSync(join(folder, file)).size;
        }
        catch {
            return total;
        }
    }, 0);
}
/** The names a recording's exported video can have, relative to the run folder: whole or cut to its checks, as an MP4 or a WebM. */
export function exportsOf(file) {
    const name = join("videos", basename(file).replace(/\.\w+$/, ""));
    return [`${name}.mp4`, `${name}.cut.mp4`, `${name}.webm`, `${name}.cut.webm`];
}
/** Reads each recording into base64, so index.html alone carries the run. Leaves the files. */
export function inlined(folder, flows) {
    return filmsOf(flows).flatMap((file) => {
        try {
            return [{ file, base64: readFileSync(join(folder, file)).toString("base64") }];
        }
        catch {
            return [];
        }
    });
}
/** The pictures that are shown over a proof's recording, where it doesn't show the moment itself. */
export function stillsOf({ events, touches = [] }) {
    return [...touches.map((touch) => touch.shot), ...events.map((event) => event.still && event.shot)].filter((file) => typeof file === "string");
}
/** Every picture of these proofs, relative to the run folder. */
export function picturesOf(flows) {
    return [...new Set(flows.flatMap((flow) => [...flow.events.flatMap((event) => [event.shot, ...(event.also ?? []).map((other) => other.shot)].filter((file) => file !== undefined)), ...stillsOf(flow)]))];
}
/** The pictures and saved pages, for a player whose parts are all beside it. */
export function filesBeside(flows) {
    return [...picturesOf(flows), ...new Set(flows.flatMap((flow) => flow.events.flatMap((event) => event.html ?? [])))];
}
/** Reads each HTML capture into the player and leaves the files beside it for opening on their own. */
export function inlinedPages(folder, flows) {
    const files = [
        ...new Set(flows.flatMap((flow) => flow.events.flatMap((event) => (event.html ? [event.html] : [])))),
    ];
    return files.flatMap((file) => {
        try {
            return [{ file, html: readFileSync(join(folder, file), "utf8") }];
        }
        catch {
            return [];
        }
    });
}
/** Writes a file so that whoever opens it finds the old one or the new one, never half of it. */
export function writeWhole(path, text) {
    writeFileSync(`${path}.new`, text);
    renameSync(`${path}.new`, path);
}
