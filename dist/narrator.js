import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { firstLine, judged, UnclearCheck } from "./assertion.js";
import { behind } from "./clock.js";
import { tailHold, waitBeforeNext } from "./hold.js";
import { capturePage } from "./capture.js";
import { rememberLoaded } from "./loaded.js";
import { addressRule } from "./address.js";
import { everyText, Hidden } from "./hidden.js";
import { Masks } from "./masking.js";
import { Session } from "./session.js";
import { isAct, listen, unheard } from "./looks.js";
import { OnScreen, textsOn } from "./on-screen.js";
import { hearTouches } from "./clicks.js";
import { Parts } from "./parts.js";
import { traceMark } from "./place.js";
import { addressOn, Problems } from "./problems.js";
import { Reel } from "./reel.js";
import { htmlName, shotName, stillName } from "./shots.js";
import { errorAt, placeOf, Spoken } from "./spoken.js";
import { tagRequests } from "./tag.js";
import { nothingChecked, withoutRetries } from "./result.js";
import { almost, severities } from "./settings.js";
import { emptyClaim, following, StepWatch } from "./watch.js";
import { plain, whyOf } from "./why.js";
export { recordName } from "./parts.js";
/** Set by the reporter for the workers it starts: this run has a trail, so requests are worth tagging. */
export const hasTrail = "PROOF_HAS_TRAIL";
/** How long a call nobody waited for is given to end before it is reported. */
const forgottenWait = 10_000;
/** The pictures the browser drew around a click have arrived by then. */
const stillWait = 200;
/** A picture of the page before can still arrive this long after the page went on. */
const lateFrame = 50;
const howToCheck = `${nothingChecked} Say what should be true at the end:
    await proof.check("The plan is Pro", expect(page.getByText("Pro")).toBeVisible());`;
function messageOf(error) {
    return error instanceof Error ? error.message : String(error?.message ?? error);
}
function isLimit(message = "") {
    return /^(Error: )?Test timeout of/.test(plain(message));
}
/** Playwright names a call after the function that made it, which here is the tool's own. */
async function asNamed(called, work) {
    try {
        return await work;
    }
    catch (error) {
        if (error instanceof Error) {
            const from = error.message;
            error.message = from.replace(/^(page|locator|frame)\.\w+:/, `${called}:`);
            if (error.stack)
                error.stack = error.stack.replace(from, () => error.message);
        }
        throw error;
    }
}
/** Lets a check that is handed one of this page's waits know which one it is, also when it is over. */
function followWaits(page) {
    const own = page;
    for (const name of ["waitForEvent", "waitForFunction", "waitForRequest", "waitForResponse", "waitForSelector"]) {
        const wait = own[name]?.bind(page);
        if (wait)
            own[name] = (...args) => following(() => asNamed(`page.${name}`, wait(...args)), { page });
    }
    const element = Object.getPrototypeOf(page.locator("html"));
    if (element.waitFor.followed)
        return;
    const { waitFor } = element;
    element.waitFor = Object.assign(function (...args) {
        return following(() => asNamed("locator.waitFor", waitFor.apply(this, args)), { page: this.page() });
    }, { followed: true });
}
/** The attachment name of a page's recording, counted from 0. */
export function filmName(index) {
    return `proof-film-${String(index + 1).padStart(2, "0")}.webm`;
}
function newTraceId() {
    return traceMark + randomBytes(12).toString("hex");
}
function traceparentOf(traceId) {
    return `00-${traceId}-${randomBytes(8).toString("hex")}-01`;
}
export function narrator(testInfo, options = {}) {
    /** What was said, with the runner's clock. Seconds are worked out when it is written down. */
    const spokenOf = [];
    const parts = new Parts(testInfo);
    const reel = new Reel((index) => parts.path(filmName(index)));
    let traces = [];
    let stepCount = 0;
    const lane = [];
    const actors = [];
    const visits = [];
    const notCovered = [];
    const calls = [];
    /** The errors already on the timeline, as Playwright will report them at the end. */
    const told = [];
    const safeParams = options.safeParams ?? [];
    const addresses = addressRule(safeParams);
    const masks = new Masks(options.mask);
    const session = new Session(safeParams);
    const contexts = new Map();
    const signedIn = new Set();
    const keptSignIns = new Map();
    /** The proof is written down, and what still runs belongs to nothing. */
    let over = false;
    const readings = [];
    const problems = new Problems(() => ({ at: Date.now(), step: currentStep() }), addresses);
    const steps = new StepWatch(testInfo, (error) => void broke(error));
    /** Per step: the actor named by the test, the first to navigate or write, the first to send anything. */
    const named = new Map();
    const acted = new Map();
    const sent = new Map();
    const screenshots = options.screenshots ?? true;
    const moments = options.html ?? "fails";
    const loaded = new Map();
    let tagging;
    let shownContext;
    let zero;
    /** When the shown actor's first page opened. A deferred video starts later than this. */
    let opened;
    let start;
    let starting;
    let loadTook;
    let last;
    let traceId = newTraceId();
    /** Pages whose filming waits for something to show. */
    const late = new Set();
    const begun = [];
    const touches = [];
    /** Every one there was, in order. */
    const pressed = [];
    /** When each page last went to another address. */
    const wentAt = new Map();
    /** Per page, what has to be ready before anything is done on it: its recording, and the ear for clicks. */
    const ready = new Map();
    /** Which call the flow made last on each page. */
    const lastCalls = new Map();
    const stopListening = [];
    let taken = 0;
    let shownActor;
    // What the server does before the first step belongs to this proof too.
    traces.push({ step: -1, traceId });
    /** Second 0: the first recording's start, or, with none, the first thing that was said. */
    function zeroNow() {
        return zero ?? reel.zero();
    }
    function secondsAt(ms) {
        const from = zeroNow() ?? spokenOf[0]?.ms;
        return from === undefined ? 0 : Math.max(0, (ms - from) / 1000);
    }
    function seconds() {
        return secondsAt(Date.now());
    }
    function capturesHtml(kind) {
        // Asked for by name, so it is saved whatever else is.
        if (kind === "snapshot")
            return true;
        if (kind === "fail")
            return moments !== false;
        if (kind === "check")
            return moments === "checks" || moments === "all";
        return moments === "all";
    }
    async function capture(page, name, missing, picture) {
        if (!page)
            return undefined;
        try {
            const files = loaded.get(page.context());
            const saved = await unheard(() => capturePage(page, { missing, ...(files && { loaded: files }), ...(picture && { picture }) }));
            // The browser's own "can't be reached" page repeats the whole address.
            const html = page.url().startsWith("chrome-error:") ? saved.replace(/>[^<]+</g, addresses) : saved;
            await writeFile(parts.path(name), html);
            await parts.keep(name, "text/html");
            return name;
        }
        catch (error) {
            missing.push(`the page itself: ${firstLine(error)}`);
            return undefined;
        }
    }
    /** What a page shows of what nobody should see is told: its picture and the recording have it. */
    async function look(pages, where) {
        await Promise.all(pages.flatMap((index) => reel.pageAt(index) ?? []).map(async (page) => onScreen.saw(await textsOn(page), where)));
    }
    const onScreen = new OnScreen();
    function shownSecrets() {
        const covered = new Set(masks.secrets.map(({ value }) => value.trim()));
        return onScreen.found([...(options.secrets ?? []), ...session.secrets].filter(({ value }) => !covered.has(value.trim())));
    }
    /** A picture that was taken elsewhere: of a page that is gone by now. */
    async function keep(png) {
        const name = shotName(taken);
        taken += 1;
        writeFileSync(parts.path(name), png);
        await parts.keep(name, "image/png");
        return { name, png };
    }
    async function shoot(page) {
        if (!screenshots || !page)
            return undefined;
        const name = shotName(taken);
        taken += 1;
        try {
            const png = await unheard(() => page.screenshot({ path: parts.path(name), timeout: 2_000, caret: "initial" }));
            await parts.keep(name, "image/png");
            return { name, png };
        }
        catch {
            return undefined;
        }
    }
    /**
     * Notes a click or a typed field. One that nothing shows is not: the page can scroll to a button, or put it
     * there, and have it pressed before it is drawn. The next picture will do when it stood there still.
     */
    async function touched(index, touch) {
        if (!touch)
            return;
        // A double click, or a second one on the same spot, is pointed at once.
        const before = pressed.at(-1);
        pressed.push(touch);
        const isSpot = (one) => one.page === touch.page && one.kind === touch.kind && Math.hypot(one.x - touch.x, one.y - touch.y) < 5;
        const moved = before !== undefined && (touch.since === "unseen" || (touch.since ?? 0) > before.ms);
        if (before && !moved && isSpot(before) && touch.ms - before.ms < 1_000)
            return;
        await sleep(stillWait);
        const film = reel.film(index);
        const seen = film?.still(touch.ms, touch.since);
        const still = seen !== "unseen" ? seen : touch.stayed === undefined ? undefined : film?.after(touch.stayed);
        if (seen === "unseen" && !still)
            return;
        const shot = still && stillName(touches.length);
        touches.push({ ms: touch.ms, index, touch, ...(shot !== undefined && { shot }) });
        if (!still || shot === undefined)
            return;
        await writeFile(parts.path(shot), still);
        await parts.keep(shot, "image/jpeg");
    }
    async function startVideo(page) {
        if (start && shownContext?.pages().length) {
            starting ??= start().then(() => {
                zero = Date.now();
                // Hold the screen that just appeared before saying anything about it.
                last = zero;
            });
            await starting;
        }
        const only = page && reel.indexOf(page);
        for (const index of [...late]) {
            if (page && index !== only)
                continue;
            late.delete(index);
            begun.push(reel.film(index).start());
            await begun.at(-1);
            last = Math.max(last ?? 0, Date.now());
        }
    }
    let queue = Promise.resolve();
    /** One thing is said at a time, so a call nobody waited for can't get in the middle of another. */
    function inTurn(work) {
        const turn = queue.then(work);
        queue = turn.catch(() => undefined);
        return turn;
    }
    /** Hands the test a promise that is reported if the test never waits for it. */
    function spoken(name, place, work) {
        const call = { place, name };
        const made = new Spoken((resolve, reject) => {
            // Once the test is over, its answer would only break the next one.
            const tell = (how) => {
                call.done = true;
                if (!over)
                    how();
            };
            work().then((value) => tell(() => resolve(value)), (error) => tell(() => reject(error)));
        });
        calls.push(Object.assign(call, { spoken: made }));
        // Reported at the end instead of crashing the worker, when nobody listens.
        Promise.prototype.then.call(made, undefined, () => undefined);
        return made;
    }
    /** A text the player can show, or an error at the line that gave something else. */
    function textOf(call, text, place) {
        if (typeof text === "string" && text.trim() !== "")
            return text;
        throw errorAt(place, new Error(`Write the text for the reader first: ${call}("What a person sees"${call === "proof.check" ? ", expect(…)" : ""}). It was given ${text === "" ? "an empty text" : text === undefined ? "nothing" : `an ${typeof text}`.replace(/^an (?![aeiou])/, "a ")}.`));
    }
    /** Steps, hints and snapshots wait until the last thing could be read. */
    async function say(kind, text, more = {}, actor) {
        if (kind === "snapshot")
            await startVideo();
        if (last !== undefined)
            await sleep(waitBeforeNext(Date.now() - last));
        const about = reel.current(actor);
        // A step that names its actor is seen on that actor's page from its start.
        if (about !== undefined && actor !== undefined)
            reel.cut(about);
        await mark(kind, text, { ms: Date.now(), pages: about === undefined ? [] : [about] }, more);
    }
    /** Puts something on the timeline at a moment that has just been, with the picture of that moment. */
    async function mark(kind, text, { ms, pages, valuesOnly, elsewhere }, more = {}) {
        if (over)
            return;
        last = Math.max(last ?? 0, ms);
        const order = said;
        said += 1;
        const about = pages.at(-1);
        const others = pages.slice(0, -1);
        const [taken, ...rest] = await Promise.all([elsewhere?.picture ? keep(elsewhere.picture) : shoot(reel.pageAt(about)), ...others.map((each) => shoot(reel.pageAt(each)))]);
        // A page that crashed or closed can't be pictured any more: the last picture before it is shown.
        const shot = taken?.name ?? (kind === "fail" ? [...spokenOf].reverse().find(({ event }) => event.shot && event.page === about)?.event.shot : undefined);
        readings.push(...[...contexts.keys()].map((each) => session.read(each)));
        const where = `what is on screen at the ${kind} “${text}”`;
        if (elsewhere)
            onScreen.saw(elsewhere.texts ?? [], where);
        else
            await look(pages, where);
        const missing = [];
        if (screenshots && !taken && about !== undefined)
            missing.push("a picture of this moment");
        const html = capturesHtml(kind) ? await capture(reel.pageAt(about), htmlName(order), missing, taken?.png) : undefined;
        const spoken = {
            ms,
            order,
            event: {
                at: 0,
                kind,
                text,
                takenAt: new Date(ms).toISOString(),
                ...more,
                ...(about !== undefined && { page: about }),
                ...(valuesOnly && { valuesOnly: true }),
                ...(others.length > 0 && { also: others.map((page, index) => ({ page, ...(rest[index] !== undefined && { shot: rest[index].name }) })) }),
                ...(shot !== undefined && { shot }),
                ...(html !== undefined && { html }),
                ...(missing.length > 0 && { missing }),
            },
        };
        spokenOf.push(spoken);
        spokenOf.sort((a, b) => a.ms - b.ms || a.order - b.order);
        writeDown();
        // What was checked has to be on film before the flow changes it.
        if (kind !== "check" && kind !== "fail")
            return;
        // Whatever comes next may change it, on the page or behind it, so the flow waits here.
        await sleep(Math.max(0, ms + behind * 1000 + 20 - Date.now()));
        wasLate(spoken, about);
    }
    /** The page it looked at may not have been drawn for the recording, which then still shows the one before. */
    function wasLate(spoken, about) {
        const drawn = about === undefined ? undefined : reel.film(about)?.drawnAt;
        if (spoken.event.shot === undefined || about === undefined || drawn === undefined || drawn >= (wentAt.get(about) ?? Number.NEGATIVE_INFINITY) + lateFrame)
            return;
        spoken.event.still = true;
        writeDown();
    }
    let said = 0;
    /** The marks as they are written down, in seconds. */
    function eventsNow() {
        const from = zeroNow();
        return spokenOf.map(({ ms, event }) => ({ ...event, at: secondsAt(ms), ...(from !== undefined && ms < from && { before: true }) }));
    }
    function writeDown() {
        if (over)
            return;
        tellKnown();
        parts.soFar(written(recordNow()));
    }
    function secretsNow() {
        return [...masks.secrets, ...(options.secrets ?? [])];
    }
    function tellKnown() {
        parts.known([...secretsNow().map((each) => ({ ...each, kind: "hidden" })), ...session.secrets]);
    }
    /** The record as it may be read: without hidden values, and with addresses that give nothing away. */
    function written(record) {
        const hidden = new Hidden(secretsNow());
        const { carries, ...rest } = record;
        const clean = everyText(rest, (text) => addresses(hidden.text(text)));
        return { ...clean, ...(carries && { carries: { ...carries, ...(hidden.left.size > 0 && { notHidden: [...hidden.left] }) } }) };
    }
    function remember(error) {
        told.push(plain(messageOf(error)));
    }
    const refused = [];
    const oldSignIns = [];
    /** Something broke outside every check. */
    function broke(error, outside = true) {
        remember(error);
        const why = whyOf(error);
        const doing = isLimit(messageOf(error)) ? steps.doing() : undefined;
        if (doing)
            why.sentence = why.sentence.replace(/\.$/, ` while ${doing}.`);
        else if (problems.crashed && !/^Error: expect|^expect/.test(why.full))
            why.sentence = "The page crashed.";
        const about = reel.current();
        const ms = Date.now();
        return inTurn(async () => {
            // When it can't start, what broke must still be told.
            await startVideo().catch(() => undefined);
            const elsewhere = refused.find((each) => each.picture && why.full.includes(plain(each.message).split("\n")[0]));
            await mark("fail", why.sentence, { ms, pages: about === undefined ? [] : [about], elsewhere }, { why, ...(outside && { outside: true }) });
        });
    }
    function currentStep() {
        return stepCount - 1;
    }
    function seen(actor, strongly) {
        if (stepCount === 0)
            return;
        const step = currentStep();
        if (strongly && !acted.has(step))
            acted.set(step, actor);
        if (!sent.has(step))
            sent.set(step, actor);
    }
    function follow(actor, page, film) {
        const index = reel.add(actor, page, film && { ...(film.size && { size: film.size }) });
        if (film?.late && index === reel.current(actor))
            late.add(index);
        else if (film)
            begun.push(reel.film(index).start().catch(() => undefined));
        if (film) {
            const listening = hearTouches(page, (touch) => void readings.push(Promise.resolve(touch).then((each) => touched(index, each)).catch(() => undefined)), () => lastCalls.get(page));
            const all = Promise.all([listening, ...(late.has(index) ? [] : [begun.at(-1)])]);
            ready.set(page, Promise.race([all, sleep(1_000)]).then(() => ready.delete(page)));
        }
        page.on("framenavigated", (frame) => { if (frame === page.mainFrame())
            wentAt.set(index, Date.now()); });
        // Another window opened by the flow is what its actor sees next.
        if (index !== reel.current(actor))
            reel.use(index, true);
        problems.follow(actor, page);
        const waitForURL = page.waitForURL.bind(page);
        page.waitForURL = (url, urlOptions) => following(() => steps.wait(`the address to be ${String(url)}`, () => asNamed("page.waitForURL", waitForURL(url, urlOptions))), { page });
        followWaits(page);
        const redirected = new Map();
        page.on("request", (request) => {
            session.request(request);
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
            session.address(request.url());
            const chain = [];
            for (let from = request.redirectedFrom(); from; from = from.redirectedFrom())
                chain.unshift(from.url());
            if (chain.length > 0)
                redirected.set(request.url(), chain);
        });
        const arrived = (url) => {
            const redirects = redirected.get(url);
            redirected.delete(url);
            const now = Date.now();
            session.address(url);
            visits.push({
                at: 0,
                takenAt: new Date(now).toISOString(),
                actor,
                url,
                step: currentStep(),
                ...(redirects && { redirects }),
            });
        };
        // A window that another page opened has often loaded before it is heard of.
        if (/^https?:/.test(page.url()))
            arrived(page.url());
        page.on("framenavigated", (frame) => {
            if (frame === page.mainFrame() && /^https?:/.test(frame.url()))
                arrived(frame.url());
        });
    }
    async function watch(name, context, watched = {}) {
        if (!actors.includes(name)) {
            actors.push(name);
            contexts.set(context, name);
            await masks.onto(context);
            loaded.set(context, rememberLoaded(context));
            for (const page of context.pages())
                follow(name, page, watched.film);
            context.on("page", (page) => follow(name, page, watched.film));
            if (stopListening.length === 0)
                hear(context);
        }
        if (watched.shown) {
            shownActor = name;
            shownContext = context;
            start = watched.start;
            const open = () => {
                opened ??= Date.now();
                if (!start && !watched.film)
                    zero ??= opened;
            };
            if (context.pages().length > 0)
                open();
            else
                context.once("page", open);
        }
        const origin = options.origin;
        if (!origin)
            return;
        tagging ??= tagRequests(context.browser(), {
            origin,
            ...(options.alsoTag && { also: options.alsoTag }),
            traceparent: () => traceparentOf(traceId),
        });
        await tagging;
    }
    function hear(to) {
        if (stopListening.length === 0)
            stopListening.push(listen(to, heard));
    }
    /** Every call of the flow, with the page it is for. */
    function heard(call) {
        if ("route" in call) {
            const from = call.route && addressOn(call.route, call.url, addresses);
            noted({ name: `answered by the flow, not the app: ${from ?? "a request"}`, effect: "stand-in", standIn: true });
            return undefined;
        }
        const index = reel.indexOf(call.page);
        if (call.method === "close")
            return ready.get(call.page);
        const claim = steps.now();
        if (index === undefined) {
            if (claim)
                claim.strange = true;
            return undefined;
        }
        if (claim && !claim.pages.includes(call.page))
            claim.pages.push(call.page);
        reel.use(index, claim !== undefined || call.method === "expect" || isAct(call.method));
        if (!isAct(call.method))
            return undefined;
        callsMade += 1;
        lastCalls.set(call.page, /^(selectOption|fill|setInputFiles)$/.test(call.method) ? String(callsMade) : "");
        return ready.get(call.page);
    }
    let callsMade = 0;
    async function checked(text, claim, place, assertion, { severity, pause }) {
        // What is checked is about to be judged, so it should be on film by then.
        const filming = startVideo();
        filming.catch(() => undefined);
        let failure;
        let tested = [];
        try {
            const { soft, tested: found } = await judged(steps, claim, assertion);
            tested = found;
            if (soft !== undefined)
                failure = { error: soft[0], soft };
        }
        catch (error) {
            const named = error instanceof UnclearCheck ? errorAt(place, new Error(`${error.message}\n\nThe check: "${text}"`)) : error;
            failure = { error: named, soft: [] };
        }
        // A check is of something a viewer can see, so what it looked at is brought on screen. What is hidden or gone stays so.
        for (const element of claim.own.flatMap((each) => each.element ?? [])) {
            const first = element.first();
            if (!(await first.isVisible().catch(() => false)))
                continue;
            // A panel that still slides in is not on screen yet, though the assertion holds already.
            await first
                .evaluate(async (node) => {
                const moving = document.getAnimations().filter((each) => each.effect.target?.contains(node) && each.effect.getComputedTiming().endTime !== Infinity);
                await Promise.race([Promise.allSettled(moving.map((each) => each.finished)), new Promise((done) => setTimeout(done, 3_000))]);
            })
                .catch(() => undefined);
            await first.scrollIntoViewIfNeeded({ timeout: 1_000 }).catch(() => undefined);
        }
        // The evidence is of this moment. Time to read it comes after.
        const ms = Date.now();
        const looked = [...new Set([...claim.pages, ...claim.own.flatMap((each) => each.page ?? [])].flatMap((page) => reel.indexOf(page) ?? []))];
        const about = reel.current();
        const moment = { ms, pages: looked.length > 0 ? looked : about === undefined ? [] : [about], valuesOnly: looked.length === 0 && !claim.strange };
        if (looked.length > 0)
            reel.use(looked.at(-1), true);
        if (failure)
            tested = claim.own.flatMap((each) => (each.what ? [each.what] : []));
        const more = { ...(severity !== undefined && { severity }), ...(pause !== undefined && { pause }), ...(tested.length > 0 && { tested: [...new Set(tested)] }), ...(claim.strange && { notFilmed: true }) };
        await filming;
        if (!failure)
            return mark("check", text, moment, more);
        const { error, soft } = failure;
        for (const each of soft.length > 0 ? soft : [error])
            remember(each);
        await mark("fail", text, moment, { ...more, ...(soft.length > 0 && { soft: true }), why: whyOf(error) });
        if (soft.length === 0)
            throw error;
    }
    /** `proof.check`. Reading it opens a claim, so that assertions written as its argument count as its own. */
    function checker() {
        const { claim, close } = steps.open();
        let used = false;
        const check = (text, assertion, checkOptions = {}) => {
            if (!used)
                close();
            // `check` kept in a variable and called again: what it was given is all there is to go by.
            const mine = used ? emptyClaim() : claim;
            used = true;
            // A check written inside another check is something the outer one tests.
            const inside = steps.begin("assertion");
            const place = placeOf(check);
            textOf("proof.check", text, place);
            if (checkOptions.severity !== undefined && !severities.includes(checkOptions.severity)) {
                throw errorAt(place, new Error(`A check's severity is "critical", "major" or "minor", not ${JSON.stringify(checkOptions.severity)}.`));
            }
            const { pause } = checkOptions;
            if (pause !== undefined && !(typeof pause === "number" && pause >= 0 && pause <= 10)) {
                throw errorAt(place, new Error(`A check's pause is a number of seconds from 0 to 10, not ${String(pause)}.`));
            }
            const strange = Object.keys(checkOptions).find((name) => name !== "severity" && name !== "pause");
            if (strange !== undefined)
                throw errorAt(place, new Error(`A check has no option ${strange}. It has severity: "critical", "major" or "minor", and pause: seconds.`));
            return spoken(`proof.check(${JSON.stringify(text)})`, place, async () => {
                try {
                    await checked(text, mine, place, assertion, checkOptions);
                    steps.end(inside);
                }
                catch (error) {
                    steps.end(inside, error);
                    throw error;
                }
            });
        };
        return check;
    }
    function step(text, first, second) {
        const work = typeof first === "function" ? first : undefined;
        const actor = (typeof first === "function" ? second : first)?.actor;
        textOf("proof.step", text, placeOf(step));
        const meant = actor === undefined ? undefined : almost(actor, [...actors, ...(options.people ?? [])]);
        if (meant !== undefined)
            throw errorAt(placeOf(step), new Error(`Nobody in this proof is called "${actor}". Did you mean "${meant}"?`));
        return spoken(`proof.step(${JSON.stringify(text)})`, placeOf(step), async () => {
            await inTurn(async () => {
                if (actor !== undefined)
                    named.set(stepCount, actor);
                await say("step", text, {}, actor);
                traceId = newTraceId();
                traces = [...traces, { step: stepCount, traceId }];
                stepCount += 1;
            });
            return work?.();
        });
    }
    function hint(text) {
        textOf("proof.hint", text, placeOf(hint));
        return spoken(`proof.hint(${JSON.stringify(text)})`, placeOf(hint), () => inTurn(() => say("hint", text)));
    }
    function noted(row, at = Date.now()) {
        lane.push({ ...row, at: new Date(at).toISOString(), step: currentStep(), source: "test" });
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
            noted({
                ...base,
                outcome: "failed",
                milliseconds: Date.now() - started,
                detail: { ...trackOptions.detail, error: firstLine(error) },
            }, started);
            throw error;
        }
    }
    function snapshot(text) {
        textOf("proof.snapshot", text, placeOf(snapshot));
        return spoken(`proof.snapshot(${JSON.stringify(text)})`, placeOf(snapshot), () => inTurn(() => say("snapshot", text)));
    }
    /** The calls nobody waited for, each as an error at its line. */
    async function forgotten() {
        // One that a helper waits for, and nobody waits for the helper, has not ended yet.
        const missed = calls.filter((each) => !each.spoken.heard || (!each.done && testInfo.errors.length === 0));
        const settled = Promise.allSettled(missed.map((each) => Promise.prototype.then.call(each.spoken)));
        await Promise.race([settled, sleep(forgottenWait, undefined, { ref: false })]);
        return missed.map(({ place, name }) => errorAt(place, new Error(`An "await" is missing before ${name}. The flow went on without it, so its place in the recording is not certain.`)));
    }
    /** Puts what broke the test outside a check on the timeline, and what would be missed otherwise. */
    async function settle() {
        if (testInfo.status === "skipped")
            return undefined;
        const missed = await forgotten();
        const thrown = testInfo.errors.filter((each) => !told.some((message) => plain(each.message ?? each.value ?? "").includes(message)));
        const [main] = thrown;
        const inCheck = steps.neverCalled();
        const isIt = (error) => plain(error.message ?? "").includes(plain(messageOf(inCheck)));
        if (main)
            await broke(new Error(main.message ?? main.value ?? "It failed without a message."), inCheck === undefined || !isIt(main));
        else if (inCheck !== undefined && !told.includes(plain(messageOf(inCheck))))
            await broke(inCheck, false);
        for (const each of missed)
            await broke(each);
        if (missed.length > 0)
            return missed[0];
        if (testInfo.errors.length > 0)
            return undefined;
        const failed = withoutRetries(eventsNow()).find((event) => event.kind === "fail");
        // The flow caught it and went on, but a check that did not hold is never a proof.
        if (failed)
            return new Error(`A check did not hold: "${failed.text}"\n${failed.why?.full ?? ""}`);
        if (!spokenOf.some(({ event }) => event.kind === "check"))
            return new Error(howToCheck);
        return undefined;
    }
    function sayNotCovered(...what) {
        notCovered.push(...what);
    }
    async function hold() {
        // No navigation and no check: the video still needs something to hold.
        if (late.size > 0 || (start && zero === undefined)) {
            await startVideo().catch(() => undefined);
            await sleep(tailHold());
        }
        if (last !== undefined)
            await sleep(Math.max(0, tailHold() - (Date.now() - last)));
        for (const stop of stopListening)
            stop();
        await Promise.allSettled(begun);
        await reel.stop();
        await Promise.all([...readings, ...[...contexts.keys()].map((each) => session.read(each))]);
        for (const [index, clip] of reel.clips(secondsAt, filmName).entries())
            if (clip.file)
                await parts.keep(filmName(index), "video/webm");
        writeDown();
    }
    /** Each step event with the actor who acted in it, carrying the last one forward. */
    function withActors(shown) {
        let step = -1;
        let actor = shown;
        return eventsNow().map((event) => {
            if (event.kind !== "step")
                return event;
            step += 1;
            actor = named.get(step) ?? acted.get(step) ?? sent.get(step) ?? actor;
            return { ...event, actor };
        });
    }
    /** The touches that are on film, placed on it. */
    function touchesNow(clips) {
        const from = zeroNow() ?? 0;
        const part = (value) => Math.round(value * 10_000) / 10_000;
        return touches.flatMap(({ ms, index, touch, shot }) => {
            const film = reel.film(index)?.shows(touch.window);
            const at = secondsAt(ms);
            if (!film || ms <= from || at < clips[index].from || touch.x > touch.window.width || touch.y > touch.window.height)
                return [];
            const { width, height } = touch;
            return [{ at, page: index, kind: touch.kind, x: part(touch.x / film.width), y: part(touch.y / film.height), ...(touch.kind === "type" && { width: part(width / film.width), height: part(height / film.height) }), ...(shot !== undefined && { shot }) }];
        }).sort((a, b) => a.at - b.at);
    }
    let untagged = [];
    let endedAt;
    /** Everything so far, in seconds from the first recording. */
    function recordNow(shown = shownActor ?? actors[0] ?? "none") {
        const events = withActors(shown);
        const from = zeroNow() ?? spokenOf[0]?.ms;
        const clips = reel.clips(secondsAt, filmName);
        const known = secretsNow().map((each) => each.value);
        const notKnownNow = [...keptSignIns].flatMap(([name, isKnown]) => (isKnown(known) ? [] : [name]));
        const withPassword = [...signedIn, ...[...masks.typedIn].flatMap((each) => contexts.get(each) ?? [])];
        const open = [...session.heldBy].flatMap((each) => contexts.get(each) ?? []).filter((name) => !withPassword.includes(name));
        const shows = shownSecrets();
        const cuts = reel.settled(secondsAt, shown, [...spokenOf.flatMap(({ ms, event }) => (event.page === undefined ? [] : [{ ms, page: event.page }])), ...touches.map(({ ms, index }) => ({ ms, page: index }))]);
        return {
            shown,
            ...(options.address !== undefined && { address: options.address }),
            ...(oldSignIns.length > 0 && { oldSignIns: [...oldSignIns] }),
            ...(options.scenario && { scenario: options.scenario }),
            events,
            ...(from !== undefined && { zeroAt: from }),
            ...(opened !== undefined && { openedAt: opened }),
            ...(loadTook !== undefined && { loadSeconds: loadTook / 1000 }),
            endedAt: endedAt ?? Date.now(),
            actors: [...actors],
            traces: [...traces],
            lane: [...lane],
            visits: visits.map((visit) => ({ ...visit, at: secondsAt(Date.parse(visit.takenAt)) })),
            ...(clips.length > 0 && { clips, cuts }),
            ...(touches.length > 0 && { touches: touchesNow(clips) }),
            carries: {
                ...(shows.length > 0 && { onScreen: shows }),
                signedIn: [...new Set(withPassword)],
                ...(notKnownNow.length > 0 && { keptSignIns: notKnownNow }),
                ...(open.length > 0 && { sessions: open }),
                masks: masks.names,
                matched: [...masks.matched],
                ...(safeParams.length > 0 && { safeParams }),
                ...(session.notSearched.size > 0 && { notSearched: [...session.notSearched] }),
            },
            ...(untagged.length > 0 && { untagged }),
            ...(notCovered.length > 0 && { notCovered: [...notCovered] }),
            ...(problems.list.length > 0 && { problems: problems.list.map((each) => ({ ...each, at: secondsAt(each.at) })) }),
        };
    }
    async function finish(shown) {
        const tagged = await tagging;
        await tagged?.stop();
        untagged = [...(tagged?.refused ?? [])].map(([address, why]) => `${address}: ${why}`);
        endedAt = Date.now();
        const record = written(recordNow(shown));
        tellKnown();
        await parts.done(record);
        over = true;
        return record;
    }
    async function drop() {
        over = true;
        for (const stop of stopListening)
            stop();
        await Promise.allSettled(begun);
        await reel.stop();
        await (await tagging)?.stop();
        parts.drop();
    }
    const proof = {
        step,
        hint,
        get check() {
            return checker();
        },
        note,
        track,
        snapshot,
        notCovered: sayNotCovered,
    };
    /** How long the first page took to draw, for the opening card. */
    function loadedIn(milliseconds) {
        loadTook ??= milliseconds;
    }
    return { proof, watch, startVideo, loadedIn, guard: (context) => masks.onto(context), passwordsIn: (context) => masks.passwordsIn(context), signInWasOld: (actor, minutes) => void oldSignIns.push({ actor, minutes }), signInFailed: (failed) => void refused.push(failed), startOver: (name) => void visits.splice(0, visits.length, ...visits.filter((each) => each.actor !== name)), signedIn: (name, isKnown) => void (signedIn.add(name), isKnown && keptSignIns.set(name, isKnown)), hear, settle, hold, finish, drop };
}
