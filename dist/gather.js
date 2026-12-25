import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { partsOf, recordName } from "./parts.js";
import { sealedName, unseal } from "./sealed.js";
import { snapsFolder, shotsFolder } from "./shots.js";
/** `text` as part of a file name, on any system. */
export function safeName(text) {
    const plain = text.normalize("NFC").replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^[-.]+|[-.]+$/g, "");
    return plain.slice(0, 60) || "proof";
}
/** What a test recorded: from the run's own folder, also when its worker died, else as attached. */
function sourceOf(parts, testId, result) {
    const attached = new Map();
    for (const each of result.attachments)
        if (each.path !== undefined)
            attached.set(each.name, each.path);
    const others = new Map([...attached].filter(([name]) => name.endsWith(".webm")));
    const folder = partsOf(parts, testId, result.retry);
    const written = join(folder, recordName);
    if (existsSync(written)) {
        const record = JSON.parse(readFileSync(written, "utf8"));
        return { record, find: (name) => [join(folder, name)].find((path) => existsSync(path)) ?? attached.get(name), others };
    }
    const body = result.attachments.find((each) => each.name === recordName)?.body;
    if (body === undefined)
        return undefined;
    return { record: JSON.parse(body.toString("utf8")), find: (name) => attached.get(name), others };
}
export function gathered(run, parts, testId, result, prefix, key) {
    const source = sourceOf(parts, testId, result);
    if (!source)
        return undefined;
    const { record, find, others } = source;
    function bring(from, to) {
        mkdirSync(dirname(join(run, to)), { recursive: true });
        // The tool's own files move. An attachment also belongs to Playwright's report, so it is copied.
        if (from.startsWith(parts))
            renameSync(from, join(run, to));
        else
            copyFileSync(from, join(run, to));
    }
    const placed = new Map();
    /** Brings a file once, and gives its new name; undefined when there is no such file. */
    function place(name, folder, lead) {
        if (name === undefined)
            return undefined;
        if (!placed.has(name)) {
            const from = find(name);
            const to = `${folder}/${prefix}-${name.replace(lead, "")}`;
            if (from)
                bring(from, to);
            placed.set(name, from && to);
        }
        return placed.get(name);
    }
    const events = record.events.map(({ shot, html, also, ...rest }) => {
        const shotTo = place(shot, shotsFolder, /^proof-shot-/);
        const htmlTo = place(html, snapsFolder, /^proof-html-/);
        const alsoTo = also?.map(({ page, shot: other }) => {
            const to = place(other, shotsFolder, /^proof-shot-/);
            return { page, ...(to !== undefined && { shot: to }) };
        });
        return { ...rest, ...(alsoTo && { also: alsoTo }), ...(shotTo !== undefined && { shot: shotTo }), ...(htmlTo !== undefined && { html: htmlTo }) };
    });
    const touches = record.touches?.map(({ shot, ...touch }) => {
        const to = place(shot, shotsFolder, /^proof-shot-/);
        return { ...touch, ...(to !== undefined && { shot: to }) };
    });
    const clips = record.clips?.map(({ file, ...clip }, index) => {
        if (file === undefined)
            return clip;
        const from = find(file);
        if (from === undefined)
            return { ...clip, missing: "The recording was cut off with the test." };
        const to = `${prefix}-${index + 1}-${safeName(clip.label)}.webm`;
        bring(from, to);
        return { ...clip, file: to };
    });
    const films = (clips ?? []).flatMap((clip) => (clip.file === undefined ? [] : [clip.file]));
    if (!clips) {
        for (const [name, path] of others) {
            const to = `${prefix}-${safeName(name.replace(/\.webm$/, ""))}.webm`;
            bring(path, to);
            if (name === `${record.shown}.webm`)
                films.unshift(to);
            else
                films.push(to);
        }
    }
    const sealed = join(partsOf(parts, testId, result.retry), sealedName);
    const known = key !== undefined && existsSync(sealed) ? unseal(readFileSync(sealed), key) : undefined;
    rmSync(partsOf(parts, testId, result.retry), { recursive: true, force: true });
    const opening = clips?.[record.cuts?.[0]?.page ?? 0]?.file;
    const video = opening ?? films[0];
    return {
        record: { ...record, events, ...(touches && { touches }), ...(clips && { clips }) },
        ...(known && { known }),
        ...(video !== undefined && { video }),
        extraVideos: films.filter((each) => each !== video),
    };
}
