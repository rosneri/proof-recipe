import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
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
    const visits = [];
    /** Per step: the actor named by the test, the first to navigate or write, the first to send anything. */
    const named = new Map();
    const acted = new Map();
    const sent = new Map();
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
            // Attached from a file: a body-only attachment has no path for the reporter to copy.
            const path = testInfo.outputPath(name);
            await writeFile(path, html);
            await testInfo.attach(name, { path, contentType: "text/html" });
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
    async function say(kind, text, severity) {
        if (last !== undefined)
            await sleep(waitBeforeNext(Date.now() - last));
        last = Date.now();
        const event = { at: seconds(), kind, text, takenAt: new Date(last).toISOString(), ...(severity !== undefined && { severity }) };
        const index = events.length;
        const shot = await shoot(shotName(index));
        const html = capturesHtml(kind) ? await capture(htmlName(index)) : undefined;
        events.push({ ...event, ...(shot !== undefined && { shot }), ...(html !== undefined && { html }) });
    }
    function currentStep() {
        return Math.max(0, traces.length - 1);
    }
    function seen(actor, strongly) {
        if (traces.length === 0)
            return;
        const step = currentStep();
        if (strongly && !acted.has(step))
            acted.set(step, actor);
        if (!sent.has(step))
            sent.set(step, actor);
    }
    function follow(actor, page) {
        const redirected = new Map();
        page.on("request", (request) => {
            let main = false;
            try {
                main = request.isNavigationRequest() && request.frame() === page.mainFrame();
            }
            catch {
                main = false;
            }
            if (!/^https?:/.test(request.url()))
                return;
            seen(actor, main || request.method() !== "GET");
            if (!main)
                return;
            const chain = [];
            for (let from = request.redirectedFrom(); from; from = from.redirectedFrom())
                chain.unshift(from.url());
            if (chain.length > 0)
                redirected.set(request.url(), chain);
        });
        page.on("framenavigated", (frame) => {
            if (frame !== page.mainFrame() || !/^https?:/.test(frame.url()))
                return;
            const url = frame.url();
            const redirects = redirected.get(url);
            redirected.delete(url);
            const now = Date.now();
            visits.push({
                at: seconds(),
                takenAt: new Date(now).toISOString(),
                actor,
                url,
                step: currentStep(),
                ...(redirects && { redirects }),
            });
        });
    }
    async function stamped(route) {
        await route.continue({
            headers: { ...route.request().headers(), traceparent: traceparentOf(traceId) },
        });
    }
    async function watch(name, context, watched = {}) {
        if (!actors.includes(name)) {
            actors.push(name);
            for (const page of context.pages())
                follow(name, page);
            context.on("page", (page) => follow(name, page));
        }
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
    async function check(text, assertion, checkOptions = {}) {
        try {
            await assertion;
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            await say("fail", `${text}: ${firstLine(message)}`, checkOptions.severity);
            throw error;
        }
        await say("check", text, checkOptions.severity);
    }
    async function step(text, stepOptions = {}) {
        if (stepOptions.actor !== undefined)
            named.set(traces.length, stepOptions.actor);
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
    /** Each step event with the actor who acted in it, carrying the last one forward. */
    function withActors(shown) {
        let step = -1;
        let actor = shown;
        return events.map((event) => {
            if (event.kind !== "step")
                return event;
            step += 1;
            actor = named.get(step) ?? acted.get(step) ?? sent.get(step) ?? actor;
            return { ...event, actor };
        });
    }
    async function finish(shown) {
        const record = {
            shown,
            ...(options.scenario && { scenario: options.scenario }),
            events: withActors(shown),
            ...(zero !== undefined && { zeroAt: zero }),
            endedAt: Date.now(),
            actors: [...actors],
            traces: [...traces],
            lane: [...lane],
            visits: [...visits],
        };
        await testInfo.attach(recordName, {
            body: JSON.stringify(record),
            contentType: "application/json",
        });
        return record;
    }
    return { proof: { step, hint, check, note, track, snapshot }, watch, hold, finish };
}
