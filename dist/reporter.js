import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { flowName, provenFlow, runFolderName } from "./folder.js";
import { clockOffset, placed } from "./place.js";
import { describeUpdate, updateProofs } from "./update.js";
import { pagesOf } from "./diagram.js";
import { exportRun } from "./export.js";
import { inlined, inlinedPages, inlinedShots } from "./media.js";
import { playerOf } from "./player.js";
import { recordName } from "./narrator.js";
import { placedShots } from "./shots.js";
import { withForks } from "./scenarios.js";
import { summaryOf } from "./summary.js";
const margin = 5_000;
const longest = 60 * 60 * 1000;
function commitOf() {
    try {
        return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "ignore"],
        }).trim();
    }
    catch {
        return "unknown";
    }
}
function recordOf(result) {
    const attached = result.attachments.find((a) => a.name === recordName);
    if (attached?.body === undefined)
        return { shown: "none", events: [], actors: [], traces: [] };
    return JSON.parse(attached.body.toString("utf8"));
}
/** The spec file a test is written in (a test made by `variations()` is located in this package). */
function specFileOf(test) {
    let suite = test.parent;
    while (suite && suite.type !== "file")
        suite = suite.parent;
    return suite?.location?.file ?? test.location.file;
}
async function trailReader(path) {
    if (typeof path === "function")
        return path;
    if (!path)
        return undefined;
    const file = isAbsolute(path) ? path : resolve(process.cwd(), path);
    const loaded = (await import(pathToFileURL(file).href));
    return loaded.readTrail;
}
export default class ProofReporter {
    startedAt = new Date();
    ended = [];
    against;
    root;
    trail;
    inline;
    video;
    into;
    baseUrl = "";
    folder = "";
    constructor(options = {}) {
        this.against = options.against ?? process.env.PROOF_AGAINST ?? "local";
        this.root = resolve(options.out ?? process.env.PROOF_OUT ?? "out");
        this.trail = options.trail ?? process.env.PROOF_TRAIL;
        this.inline = options.inline ?? process.env.PROOF_INLINE !== "0";
        this.video = options.video ?? process.env.PROOF_VIDEO === "1";
        this.into = options.into ?? process.env.PROOF_INTO;
    }
    onBegin(config) {
        const withUrl = config.projects.find((project) => project.use.baseURL);
        this.baseUrl = String(withUrl?.use.baseURL ?? "");
        // Folder names are to the minute: never write over an earlier run (it may be the player being updated).
        const name = runFolderName(this.startedAt, this.against);
        this.folder = join(this.root, name);
        for (let n = 2; existsSync(this.folder); n += 1)
            this.folder = join(this.root, `${name}-${n}`);
    }
    onTestEnd(test, result) {
        const project = test.parent.project()?.name ?? "unknown";
        if (project === "setup")
            return;
        const recorded = recordOf(result);
        const prefix = `${flowName(specFileOf(test))}-${project}-${this.ended.length + 1}`;
        mkdirSync(this.folder, { recursive: true });
        const attached = new Map();
        for (const each of result.attachments)
            if (each.path)
                attached.set(each.name, each.path);
        const shots = placedShots(recorded.events, attached, prefix);
        for (const copy of shots.copies) {
            mkdirSync(dirname(join(this.folder, copy.to)), { recursive: true });
            copyFileSync(copy.from, join(this.folder, copy.to));
        }
        const record = { ...recorded, events: shots.events };
        let video;
        const extraVideos = [];
        for (const each of result.attachments) {
            if (each.path === undefined || !each.name.endsWith(".webm"))
                continue;
            const file = `${prefix}-${each.name}`;
            copyFileSync(each.path, join(this.folder, file));
            if (each.name === `${record.shown}.webm` && video === undefined)
                video = file;
            else
                extraVideos.push(file);
        }
        this.ended.push({
            record,
            flow: provenFlow({
                flow: flowName(specFileOf(test)),
                title: record.scenario ? `${record.scenario.group} › ${record.scenario.name}` : test.title,
                project,
                passed: result.status === "passed",
                error: result.error?.message?.split("\n").find((line) => line.trim() !== "")?.trim(),
                record,
                video,
                extraVideos,
            }),
        });
    }
    async onEnd(result) {
        if (this.ended.length === 0)
            return;
        const run = {
            against: this.against,
            baseUrl: this.baseUrl,
            commit: commitOf(),
            startedAt: this.startedAt.toISOString(),
            flows: withForks(await this.withLanes()),
        };
        // Before inlining, which removes the recordings from the folder.
        if (this.video)
            await this.exportVideos(run);
        const videos = this.inline ? inlined(this.folder, run.flows) : [];
        const pages = this.inline ? inlinedPages(this.folder, run.flows) : [];
        const pictured = run.flows.flatMap((flow) => pagesOf(flow).flatMap((lane) => lane.nodes.flatMap((node) => (node.shot ? [node.shot] : []))));
        const shots = this.inline ? inlinedShots(this.folder, pictured) : {};
        writeFileSync(join(this.folder, "index.html"), playerOf(run, videos, pages, shots));
        writeFileSync(join(this.folder, "summary.md"), summaryOf(run));
        writeFileSync(join(this.folder, "run.json"), JSON.stringify(run, null, 2));
        process.stdout.write(`\nProof player: ${join(this.folder, "index.html")}\n`);
        if (this.into)
            this.updateInto(this.into, result?.status === "interrupted");
    }
    updateInto(into, interrupted) {
        if (interrupted) {
            process.stderr.write(`The run was interrupted, so ${into} is unchanged.\n`);
            return;
        }
        try {
            process.stdout.write(describeUpdate(updateProofs(into, { from: this.folder })));
        }
        catch (error) {
            process.stderr.write(`${into} was not updated: ${String(error)}\n`);
            process.exitCode = 1;
        }
    }
    printsToStdio() {
        return false;
    }
    async exportVideos(run) {
        const { chromium } = await import("@playwright/test");
        const executablePath = process.env.PROOF_CHROMIUM;
        try {
            const browser = await chromium.launch(executablePath ? { executablePath } : {});
            try {
                const written = await exportRun(browser, this.folder, run, {
                    log: (line) => process.stdout.write(`Video export · ${line}\n`),
                });
                if (written.length)
                    process.stdout.write(`Exported ${written.length} video${written.length === 1 ? "" : "s"} to ${join(this.folder, "videos")}\n`);
            }
            finally {
                await browser.close();
            }
        }
        catch (error) {
            process.stderr.write(`The video export failed: ${String(error)}\n`);
        }
    }
    async withLanes() {
        const flows = this.ended.map((each) => each.flow);
        let read;
        try {
            read = await trailReader(this.trail);
        }
        catch (error) {
            process.stderr.write(`The trail source did not load: ${String(error)}\n`);
        }
        if (!read)
            return flows;
        const offset = await clockOffset(this.baseUrl);
        const reader = read;
        return Promise.all(this.ended.map(async ({ flow, record }) => {
            if (record.zeroAt === undefined || record.endedAt === undefined)
                return flow;
            const from = record.zeroAt + offset - margin;
            const until = Math.min(record.endedAt + offset + margin, from + longest);
            try {
                const rows = await reader({
                    baseUrl: this.baseUrl,
                    traceIds: record.traces.map((trace) => trace.traceId),
                    from: new Date(from).toISOString(),
                    until: new Date(until).toISOString(),
                });
                const server = placed(rows, record.events, record.zeroAt, offset, record.traces);
                const trail = [...flow.trail, ...server].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
                return { ...flow, trail, trailRead: true };
            }
            catch (error) {
                process.stderr.write(`The server lane of ${flow.flow} was not read: ${String(error)}\n`);
                return flow;
            }
        }));
    }
}
