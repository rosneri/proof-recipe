import { AsyncLocalStorage } from "node:async_hooks";
import { plain, thingOf } from "./why.js";
/** Each promise `following` gave out, and what it answers for. */
const answers = new WeakMap();
/** What begins while something is being called, for `following`. */
let beginning;
/** The claims of the test that is running, for what is called without knowing which one that is. */
let current;
/** The assertion or wait this promise is of, if it is one. */
export function answerFor(promise) {
    return typeof promise === "object" && promise !== null ? answers.get(promise) : undefined;
}
/** Calls an assertion or a wait, and remembers which one the promise it gives is of. */
export function following(work, about = {}) {
    const before = beginning;
    const mine = [];
    beginning = mine;
    let given;
    try {
        given = work();
    }
    finally {
        beginning = before;
        if (mine[0] && about.nothing)
            mine[0].nothing = about.nothing;
        if (mine[0] && about.page)
            mine[0].page = about.page;
        if (mine[0] && about.element)
            mine[0].element = about.element;
    }
    const [tested] = mine;
    if (!tested || !(given instanceof Promise))
        return given;
    tested.followed = true;
    const followed = new Proxy(given, {
        get(target, key) {
            const value = Reflect.get(target, key, target);
            if (typeof value !== "function")
                return value;
            if (key !== "then" && key !== "catch" && key !== "finally")
                return value.bind(target);
            return (...args) => {
                const claim = current?.getStore();
                if (!claim)
                    tested.waited = true;
                else if (!claim.own.includes(tested))
                    claim.own.push(tested);
                return Reflect.apply(value, target, args);
            };
        },
    });
    answers.set(followed, tested);
    return followed;
}
/**
 * An assertion that failed at once. While a check's argument is being worked out its error goes to the
 * check, as a promise that breaks; anywhere else it is thrown as usual.
 */
export function refused(error) {
    const claim = current?.getStore();
    if (!claim?.open)
        throw error;
    const tested = claim.own.filter((each) => each.error !== undefined).at(-1);
    if (tested)
        tested.handed = true;
    const broken = Promise.reject(error);
    broken.catch(() => undefined);
    return broken;
}
/** Says that the comparison that is running now compares something that is always there. */
export function comparedNothing(what) {
    const tested = current?.getStore()?.own.at(-1);
    if (tested && !tested.done)
        tested.nothing ??= what;
}
/** What a comparison that ended says it was given, when that is always there. */
function nothingIn(result) {
    if (typeof result?.message !== "function")
        return undefined;
    let text = "";
    try {
        text = plain(String(result.message()));
    }
    catch {
        return undefined;
    }
    const given = /^Received(?: \w+)?:\s+(?:not )?(.+)$/m.exec(text)?.[1];
    if (given === undefined)
        return undefined;
    if (/^Promise \{\}/.test(given))
        return "a promise, not the value it gives";
    return /^(Locator \{|locator\(|getBy[A-Z])/.test(given) ? "the element itself, not anything it shows" : undefined;
}
/** Waiting for a page to load, or for time to pass, tests nothing. */
function isNamedWait(title) {
    return title.startsWith("Wait for") && !/^Wait for (timeout|load state|event "(load|domcontentloaded)")/.test(title);
}
export function emptyClaim() {
    return { own: [], acted: false, pages: [] };
}
function shortly(value) {
    let text;
    try {
        text = value instanceof RegExp ? String(value) : JSON.stringify(value);
    }
    catch {
        text = undefined;
    }
    return text === undefined ? "a value" : text.length > 60 ? `${text.slice(0, 59)}…` : text;
}
function isPlain(value) {
    return typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
}
/** `Expect "toHaveText"` on `locator('#plan')` → `“#plan” to have text "Pro"`. */
function wordsOf({ category, title, params }) {
    // Older versions of Playwright write the locator behind the matcher's name.
    // A message of the test's own takes the place of the matcher's name.
    if (category === "expect" && !/^Expect "/.test(title))
        return title;
    const locator = params?.locator ?? /^Expect "[^"]+" (.+)$/.exec(title)?.[1];
    const target = typeof locator === "string" ? thingOf(locator) : undefined;
    if (category !== "expect")
        return `${title.charAt(0).toLowerCase()}${title.slice(1)}${target ? ` ${target}` : ""}`;
    const matcher = /"(?:poll |soft )*([^"]+)"/.exec(title)?.[1] ?? title;
    const words = matcher.replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`).replace("to have uRL", "to have address").replace("uRL", "address").replace("jSProperty", "property").replace("cSS", "style").replace("jSON", "JSON");
    const expected = params?.expected;
    // An assertion with nothing to compare has only its options here.
    const compared = expected !== undefined && !(isPlain(expected) && Object.keys(expected).every((key) => key === "timeout"));
    return `${target ?? (/^to have (title|address)/.test(words) ? "the page" : "a value")} ${words}${compared ? ` ${shortly(expected)}` : ""}`;
}
export class StepWatch {
    softFailure;
    /** False when this Playwright version doesn't show its steps. */
    sees;
    claims = new AsyncLocalStorage();
    running = new Set();
    begun = new Set();
    lastWait;
    opened = [];
    /** `softFailure` is told of a soft assertion that failed outside every check. */
    constructor(testInfo, softFailure = () => undefined) {
        this.softFailure = softFailure;
        current = this.claims;
        const info = testInfo;
        const add = info._addStep;
        this.sees = typeof add === "function";
        if (!add)
            return;
        info._addStep = (data, parent) => {
            const step = add.call(testInfo, data, parent);
            this.stepBegan(data, step);
            return step;
        };
    }
    stepBegan(data, step) {
        const around = [...this.running].find((each) => each.step.steps?.includes(step));
        const claim = this.claims.getStore();
        // A check inside a retried function answers for what it tests itself.
        const within = around !== undefined && around.claim === claim && (around.within || around.tested?.kind === "assertion");
        const kind = data.category === "expect" ? "assertion" : isNamedWait(data.title) ? "wait" : undefined;
        const tested = kind && !within ? this.begin(kind, wordsOf(data)) : undefined;
        if (!kind && data.category === "pw:api" && claim)
            claim.acted = true;
        const each = { step, data, within, claim, ...(tested && { tested }) };
        this.running.add(each);
        const complete = step.complete;
        step.complete = (result) => {
            this.running.delete(each);
            const error = result?.error ?? result?.softError;
            if (tested && data.category === "expect" && !tested.nothing && !data.params?.locator) {
                const nothing = nothingIn(result);
                if (nothing)
                    tested.nothing = nothing;
            }
            if (tested)
                this.end(tested, error);
            if (tested && !claim && error && result?.softError)
                this.softFailure(error);
            complete.call(step, result);
        };
    }
    /** Counts something as testing, for what Playwright has no step for. Call `end` when it is over. */
    begin(kind, what) {
        const tested = { kind, done: false, ...(what !== undefined && { what }) };
        this.claims.getStore()?.own.push(tested);
        this.begun.add(tested);
        beginning?.push(tested);
        return tested;
    }
    end(tested, error) {
        tested.done = true;
        if (error !== undefined && error !== null)
            tested.error = error;
        this.begun.delete(tested);
        if (tested.kind === "wait")
            this.lastWait = tested;
    }
    /** Counts `work` as a wait for something named. */
    async wait(what, work) {
        const tested = this.begin("wait", what);
        try {
            const value = await work();
            this.end(tested);
            return value;
        }
        catch (error) {
            this.end(tested, error);
            throw error;
        }
    }
    /**
     * Everything begun from here on belongs to the returned claim, until `close`. A check opens it
     * before its arguments are worked out, so an assertion written as an argument is counted too.
     */
    open() {
        const before = this.claims.getStore();
        const claim = { ...emptyClaim(), open: true };
        this.opened.push(claim);
        this.claims.enterWith(claim);
        return {
            claim,
            close: () => {
                delete claim.open;
                this.claims.enterWith(before);
            },
        };
    }
    /** The check that is being written or run where this is called from. */
    now() {
        return this.claims.getStore();
    }
    /** What broke while a check's arguments were worked out, so the check itself was never called. */
    neverCalled() {
        return this.opened.filter((claim) => claim.open).flatMap((claim) => claim.own.flatMap((each) => each.error ?? []))[0];
    }
    within(claim, work) {
        return this.claims.run(claim, work);
    }
    /**
     * What was already running when a check was handed a promise nobody knows: possibly that promise, or
     * part of it. One whose own promise is known, and was never waited for, can't be.
     */
    alreadyRunning(claim) {
        return [...this.begun].filter((each) => !claim.own.includes(each) && (!each.followed || each.waited));
    }
    /** What the test was in the middle of, in words: "click the button “Save”". */
    doing() {
        const now = [...this.running].filter((each) => !each.within && (each.data.category === "expect" || each.data.category === "pw:api")).at(-1);
        if (!now)
            return undefined;
        const { category, title, params } = now.data;
        const target = typeof params?.locator === "string" ? ` ${thingOf(params.locator)}` : "";
        if (category === "expect")
            return `checking${target || " something"}`;
        const verb = title.charAt(0).toLowerCase() + title.slice(1);
        return verb.startsWith("wait for") ? `waiting for${target || verb.slice("wait for".length)}` : `trying to ${verb}${target}`;
    }
    /** The last wait that ended, for a check handed the answer of a wait begun before it. */
    waitBefore(claim) {
        return this.lastWait && !claim.own.includes(this.lastWait) ? this.lastWait : undefined;
    }
}
