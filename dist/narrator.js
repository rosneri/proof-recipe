import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { tailHold, waitBeforeNext } from "./hold.js";
import { capturePage } from "./capture.js";
import { htmlName, shotName } from "./shots.js";
/** The attachment the narrator writes its record to, read by the reporter. */
export const recordName = "proof.json";
function firstLine(text) {
    return text.split("\n").find((line) => line.trim() !== "")?.trim() ?? text;
}
function newTraceId() {
    return randomBytes(16).toString("hex");
}
function traceparentOf(traceId) {
    return `00-${traceId}-${randomBytes(8).toString("hex")}-01`;
}
export function narrator(testInfo, options = {}) {
    const events = [];
    const traces = [];
    const lane = [];
    const actors = [];
    const screenshots = options.screenshots ?? true;
    const moments = options.html ?? "fails";
    const assets = new Map();
    let shownContext;
    let zero;
    let last;
    let traceId = newTraceId();
    function seconds() {
        return zero === undefined ? 0 : Math.max(0, (Date.now() - zero) / 1000);
    }
    function shownPage() {
        return shownContext
            ?.pages()
            .filter((each) => !each.isClosed())
            .at(-1);
    }
    function capturesHtml(kind) {
        if (kind === "snapshot" || kind === "fail")
            return moments !== false;
        if (kind === "check")
            return moments === "checks" || moments === "all";
        return moments === "all";
    }
    async function capture(name) {
        const page = shownPage();
        if (!page)
            return undefined;
        try {
            const html = await capturePage(page, { mask: options.mask ?? [], assets });
            await testInfo.attach(name, { body: html, contentType: "text/html" });
            return name;
        }
        catch {
            return undefined;
        }
    }
    async function shoot(name) {
        if (!screenshots)
            return undefined;
        const page = shownPage();
        if (!page)
            return undefined;
        try {
            const path = testInfo.outputPath(name);
            await page.screenshot({ path, timeout: 2_000, caret: "initial" });
            await testInfo.attach(name, { path, contentType: "image/png" });
            return name;
        }
        catch {
            return undefined;
        }
    }
    async function say(kind, text) {
        if (last !== undefined)
            await sleep(waitBeforeNext(Date.now() - last));
        last = Date.now();
        const event = { at: seconds(), kind, text, takenAt: new Date(last).toISOString() };
        const index = events.length;
        const shot = await shoot(shotName(index));
        const html = capturesHtml(kind) ? await capture(htmlName(index)) : undefined;
        events.push({ ...event, ...(shot !== undefined && { shot }), ...(html !== undefined && { html }) });
    }
    async function stamped(route) {
        await route.continue({
            headers: { ...route.request().headers(), traceparent: traceparentOf(traceId) },
        });
    }
    async function watch(name, context, watched = {}) {
        if (!actors.includes(name))
            actors.push(name);
        if (watched.shown) {
            shownContext = context;
            if (context.pages().length > 0)
                zero ??= Date.now();
            else
                context.once("page", () => (zero ??= Date.now()));
        }
        const origin = options.origin;
        if (origin)
            await context.route((url) => url.origin === origin, stamped);
    }
    async function check(text, assertion) {
        try {
            await assertion;
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            await say("fail", `${text}: ${firstLine(message)}`);
            throw error;
        }
        await say("check", text);
    }
    async function step(text) {
        await say("step", text);
        traceId = newTraceId();
        traces.push({ step: traces.length, traceId });
    }
    async function hint(text) {
        await say("hint", text);
    }
    function noted(row, at = Date.now()) {
        const step = Math.max(0, traces.length - 1);
        lane.push({ ...row, at: new Date(at).toISOString(), step, source: "test" });
    }
    function note(name, detail, effect = "note") {
        noted({ name, effect, actor: "test", ...(detail && { detail }) });
    }
    async function track(name, work, trackOptions = {}) {
        const started = Date.now();
        const base = { name, effect: trackOptions.effect ?? "note", actor: "test" };
        try {
            const value = await work();
            noted({
                ...base,
                outcome: "done",
                milliseconds: Date.now() - started,
                detail: { ...trackOptions.detail, ...trackOptions.result?.(value) },
            }, started);
            return value;
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            noted({
                ...base,
                outcome: "failed",
                milliseconds: Date.now() - started,
                detail: { ...trackOptions.detail, error: firstLine(message) },
            }, started);
            throw error;
        }
    }
    async function snapshot(text) {
        await say("snapshot", text);
    }
    async function hold() {
        if (last !== undefined)
            await sleep(Math.max(0, tailHold - (Date.now() - last)));
    }
    async function finish(shown) {
        const record = {
            shown,
            ...(options.scenario && { scenario: options.scenario }),
            events: [...events],
            ...(zero !== undefined && { zeroAt: zero }),
            endedAt: Date.now(),
            actors: [...actors],
            traces: [...traces],
            lane: [...lane],
        };
        await testInfo.attach(recordName, {
            body: JSON.stringify(record),
            contentType: "application/json",
        });
        return record;
    }
    return { proof: { step, hint, check, note, track, snapshot }, watch, hold, finish };
}
