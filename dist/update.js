import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { pageOf, readPlayer } from "./player.js";
import { withForks } from "./scenarios.js";
import { summaryOf } from "./summary.js";
function nameOf(flow) {
    return flow.scenario ? `${flow.title} (${flow.scenario.name})` : flow.title;
}
/** The files a proof points at, relative to its run folder. */
function filesOf(flow) {
    return [
        ...(flow.video === undefined ? [] : [flow.video]),
        ...flow.extraVideos,
        ...flow.events.flatMap((event) => [event.shot, event.html].filter((file) => file !== undefined)),
    ];
}
/**
 * How two proofs are matched, strictest first. The looser ones only match when a single proof on
 * each side fits, so a retitled proof or claim is still recognised.
 */
const keys = [
    (flow) => JSON.stringify([flow.flow, flow.project, flow.scenario?.group ?? flow.title, flow.scenario?.name ?? ""]),
    (flow) => JSON.stringify([flow.flow, flow.project, flow.scenario?.name ?? ""]),
];
/** For each incoming proof, the index of the existing proof it replaces. */
function matches(base, incoming) {
    const found = new Map();
    const taken = new Set();
    for (const key of keys) {
        for (const each of incoming) {
            if (found.has(each))
                continue;
            const wanted = key(each.flow);
            const at = base.flatMap((old, index) => (!taken.has(index) && key(old.flow) === wanted ? [index] : []));
            const rivals = incoming.filter((other) => !found.has(other) && key(other.flow) === wanted).length;
            const [only] = at;
            if (at.length !== 1 || rivals !== 1 || only === undefined)
                continue;
            found.set(each, only);
            taken.add(only);
        }
    }
    return found;
}
/** Whether `asked` names this proof: its title, flow file, variation, or "flow/variation". */
function isNamed(flow, asked) {
    const names = [
        flow.title,
        flow.flow,
        flow.scenario?.name,
        flow.scenario?.title,
        flow.scenario && `${flow.flow}/${flow.scenario.name}`,
    ];
    return names.some((name) => name?.toLowerCase() === asked.trim().toLowerCase());
}
function stampOf({ against, baseUrl, commit, startedAt }) {
    return { against, baseUrl, commit, startedAt };
}
function proofsOf(player) {
    return player.run.flows.map((flow, index) => ({ flow, diagram: player.diagrams[index] ?? { sequence: "", pages: "" } }));
}
function renamedFlow(flow, renamed) {
    const to = (file) => renamed.get(file) ?? file;
    return {
        ...flow,
        ...(flow.video !== undefined && { video: to(flow.video) }),
        extraVideos: flow.extraVideos.map(to),
        events: flow.events.map((event) => ({
            ...event,
            ...(event.shot !== undefined && { shot: to(event.shot) }),
            ...(event.html !== undefined && { html: to(event.html) }),
        })),
    };
}
/** A name for `file` that is in neither set: "shots/a.png" becomes "shots/u2-a.png". */
function freeName(file, taken) {
    const folder = dirname(file);
    for (let n = 2;; n += 1) {
        const name = `${folder === "." ? "" : `${folder}/`}u${n}-${basename(file)}`;
        if (!taken.has(name))
            return name;
    }
}
/** Forks are worked out again, since a changed variation can move where its group splits. */
function reforked(flows) {
    return withForks(flows.map((flow) => {
        if (!flow.scenario)
            return flow;
        const { forksAt: _, ...scenario } = flow.scenario;
        return { ...flow, scenario };
    }));
}
/**
 * Puts `incoming`'s proofs into `base`: a proof both have is replaced where it stands, a new one is
 * added at the end, and `remove` takes proofs out by name. Nothing else changes.
 */
export function mergeProofs(base, incoming, remove = []) {
    let old = proofsOf(base);
    const removed = [];
    const dropped = [];
    const entered = [];
    for (const asked of remove) {
        const gone = old.filter((each) => isNamed(each.flow, asked));
        if (gone.length === 0)
            throw new Error(`No proof is called "${asked}". There are: ${old.map((each) => nameOf(each.flow)).join("; ")}`);
        removed.push(...gone.map((each) => nameOf(each.flow)));
        dropped.push(...gone.map((each) => each.flow));
        old = old.filter((each) => !gone.includes(each));
    }
    const recorded = (flow) => flow.verdict === "proved" || flow.video !== undefined || flow.events.length > 0;
    const all = incoming ? proofsOf(incoming) : [];
    const ignored = all.filter((each) => !recorded(each.flow)).map((each) => nameOf(each.flow));
    const fresh = all.filter((each) => recorded(each.flow));
    const found = matches(old, fresh);
    const replacedAt = new Set(found.values());
    const taken = new Set(old.flatMap((each, index) => (replacedAt.has(index) ? [] : filesOf(each.flow))));
    const used = new Set([...taken, ...fresh.flatMap((each) => filesOf(each.flow))]);
    const renamed = new Map();
    for (const file of new Set(fresh.flatMap((each) => filesOf(each.flow)))) {
        if (!taken.has(file))
            continue;
        const name = freeName(file, used);
        used.add(name);
        renamed.set(file, name);
    }
    const proofs = [...old];
    const replaced = [];
    const added = [];
    const retitled = new Map();
    for (const each of fresh) {
        let { sequence, pages } = each.diagram;
        for (const [from, to] of renamed) {
            sequence = sequence.replaceAll(from, to);
            pages = pages.replaceAll(from, to);
        }
        const flow = { ...renamedFlow(each.flow, renamed), ...(incoming && { recorded: each.flow.recorded ?? stampOf(incoming.run) }) };
        const proof = { flow, diagram: { sequence, pages } };
        entered.push(flow);
        const at = found.get(each);
        if (at === undefined) {
            proofs.push(proof);
            added.push(nameOf(flow));
            continue;
        }
        const before = old[at]?.flow;
        if (before?.scenario && flow.scenario && before.scenario.group !== flow.scenario.group) {
            retitled.set(JSON.stringify([before.flow, before.project, before.scenario.group]), flow.scenario.group);
        }
        proofs[at] = proof;
        if (before)
            dropped.push(before);
        replaced.push(nameOf(flow));
    }
    let flows = proofs.map(({ flow }) => {
        // A claim that was reworded keeps its untouched variations with it.
        const group = flow.scenario && retitled.get(JSON.stringify([flow.flow, flow.project, flow.scenario.group]));
        return group && flow.scenario ? { ...flow, scenario: { ...flow.scenario, group } } : flow;
    });
    flows = reforked(flows);
    // With nothing of the first run left, the newest run is simply the run.
    const header = incoming && flows.every((flow) => flow.recorded) && fresh.length === flows.length ? stampOf(incoming.run) : stampOf(base.run);
    if (incoming && fresh.length === flows.length)
        flows = flows.map(({ recorded: _, ...flow }) => flow);
    const wanted = new Set(flows.flatMap(filesOf));
    const pick = (kept, fromNew) => {
        const byFile = new Map(kept.map((each) => [each.file, each]));
        for (const each of fromNew)
            byFile.set(renamed.get(each.file) ?? each.file, { ...each, file: renamed.get(each.file) ?? each.file });
        return [...byFile.values()].filter((each) => wanted.has(each.file));
    };
    return {
        player: {
            run: { ...header, flows },
            diagrams: proofs.map((each) => each.diagram),
            pages: pick(base.pages, incoming?.pages ?? []),
            media: pick(base.media, incoming?.media ?? []),
        },
        replaced,
        added,
        removed,
        ignored,
        renamed,
        dropped,
        incoming: entered,
    };
}
function folderOf(path) {
    const full = resolve(path);
    const folder = existsSync(full) && statSync(full).isFile() ? dirname(full) : full;
    if (!existsSync(join(folder, "index.html")))
        throw new Error(`No proof player in ${folder}.`);
    return folder;
}
function move(folder, file, to) {
    if (!existsSync(join(folder, file)))
        return;
    mkdirSync(dirname(join(to, file)), { recursive: true });
    renameSync(join(folder, file), join(to, file));
}
function copy(from, to) {
    if (!existsSync(from))
        return;
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
}
/** Paragraphs someone added to summary.md above its list of proofs. */
function notesOf(summary) {
    const lines = summary.split("\n");
    const start = lines.findIndex((line) => line.startsWith("Proved "));
    const end = lines.findIndex((line, at) => at > start && line.startsWith("- "));
    return start === -1 || end === -1 ? "" : lines.slice(start + 1, end).join("\n").trim();
}
function exportedName(file) {
    return join("videos", basename(file));
}
/** Updates the player in `target` in place. What it replaces is moved to `replaced/`, not deleted. */
export function updateProofs(target, options) {
    const folder = folderOf(target);
    const source = options.from === undefined ? undefined : folderOf(options.from);
    if (source === folder)
        throw new Error("The new run and the player to update are the same folder.");
    if (source === undefined && !options.remove?.length)
        throw new Error("Give a run to take proofs from, or proofs to remove.");
    const read = (from) => readPlayer(readFileSync(join(from, "index.html"), "utf8"));
    const base = read(folder);
    const merge = mergeProofs(base, source === undefined ? undefined : read(source), options.remove);
    const { run } = merge.player;
    if (run.flows.length === 0)
        throw new Error("That would leave no proof in the player.");
    const unchanged = { replaced: [], added: [], removed: [] };
    const summaryPath = join(folder, "summary.md");
    const notes = existsSync(summaryPath) ? notesOf(readFileSync(summaryPath, "utf8")) : "";
    const proved = run.flows.filter((flow) => flow.verdict === "proved").length;
    const index = join(folder, "index.html");
    if (!merge.replaced.length && !merge.added.length && !merge.removed.length) {
        return { ...unchanged, ignored: merge.ignored, index, proved, total: run.flows.length, backup: "", unexported: [] };
    }
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").replace(".", "-").replace("Z", "");
    const backup = join(folder, "replaced", stamp);
    mkdirSync(backup, { recursive: true });
    // Files only the outgoing proofs used move aside, before the incoming ones take their names.
    // Incoming files never share a name with a kept proof's, so anything else named by the player is kept.
    const arriving = new Set(merge.incoming.flatMap(filesOf));
    const staying = new Set(run.flows.flatMap(filesOf).filter((file) => !arriving.has(file)));
    for (const file of new Set(merge.dropped.flatMap(filesOf))) {
        if (staying.has(file))
            continue;
        move(folder, file, backup);
        if (file.endsWith(".webm"))
            move(folder, exportedName(file), backup);
    }
    for (const file of ["index.html", "summary.md", "run.json"])
        move(folder, file, backup);
    if (source !== undefined) {
        const original = new Map([...merge.renamed].map(([from, to]) => [to, from]));
        for (const file of merge.incoming.flatMap(filesOf)) {
            const from = original.get(file) ?? file;
            copy(join(source, from), join(folder, file));
            if (file.endsWith(".webm"))
                copy(join(source, exportedName(from)), join(folder, exportedName(file)));
        }
    }
    writeFileSync(index, pageOf(merge.player));
    const summary = summaryOf(run);
    writeFileSync(summaryPath, notes ? summary.replace(/^(Proved .*)$/m, (line) => `${line}\n\n${notes}`) : summary);
    writeFileSync(join(folder, "run.json"), JSON.stringify(run, null, 2));
    const unexported = existsSync(join(folder, "videos"))
        ? run.flows.filter((flow) => flow.video && !existsSync(join(folder, exportedName(flow.video)))).map(nameOf)
        : [];
    const { replaced, added, removed, ignored } = merge;
    return { replaced, added, removed, ignored, index, proved, total: run.flows.length, backup, unexported };
}
export function describeUpdate(update) {
    const list = (label, names) => names.map((name) => `  ${label}: ${name}`);
    return [
        update.backup ? `\nUpdated ${update.index}: proved ${update.proved} of ${update.total}.` : `\n${update.index} is unchanged.`,
        ...list("recorded again", update.replaced),
        ...list("added", update.added),
        ...list("removed", update.removed),
        ...list("left as it was (the new run recorded nothing)", update.ignored),
        ...(update.backup ? [`The previous player is in ${update.backup}.`] : []),
        ...(update.unexported.length ? [`No exported video yet (npm run export -- <folder> --flow <title>): ${update.unexported.join("; ")}`] : []),
        "",
    ].join("\n");
}
