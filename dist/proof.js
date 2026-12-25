import { test as base, } from "@playwright/test";
import { dirname, join } from "node:path";
import { calledAt, callerOf } from "./at-caller.js";
import { drawing } from "./drawn.js";
import { hasTrail, narrator } from "./narrator.js";
import { namesSecret } from "./address.js";
import { fromEnvironment } from "./hidden.js";
import { Masks } from "./masking.js";
import { choicesOf, descriptionOf, misspeltField, paramsOf, secretsOf, titleFieldOf, titleOf } from "./scenarios.js";
import { almost, checkSettings } from "./settings.js";
import { SignedIn } from "./sign-in.js";
import { variationMark, variationSays, variationTitle } from "./tests.js";
export { expect } from "./expect.js";
export { recordName } from "./narrator.js";
/** Films a page from the moment its first load has drawn, or has failed, so the video shows which. */
function filmFromFirstLoad(page, told) {
    const load = drawing(page);
    const { goto, setContent } = page;
    async function first(work) {
        page.goto = goto;
        page.setContent = setContent;
        try {
            const result = await work();
            told.loadedIn(await load.ready());
            return result;
        }
        finally {
            await told.startVideo(page);
        }
    }
    page.goto = (url, options) => first(() => goto.call(page, url, options));
    page.setContent = (html, options) => first(() => setContent.call(page, html, options));
}
/** The actor behind Playwright's own `page`, for a flow that asks for that instead of `actors`. */
const onlyActor = "user";
/** How long an action may take when the config sets no `actionTimeout` of its own. */
const actionLimit = 10_000;
function sessionOf(browser, baseURL, options, limits, testInfo) {
    checkSettings({ ...options });
    const opened = new Map();
    const origin = (options.stampTraces ?? process.env[hasTrail] === "1") && baseURL
        ? new URL(baseURL).origin
        : undefined;
    const scenario = options.scenario && {
        group: options.scenario.group,
        name: options.scenario.name,
        ...(options.scenario.groupDescription && { groupDescription: options.scenario.groupDescription }),
        ...(options.scenario.title && { title: options.scenario.title }),
        ...(options.scenario.description && { description: options.scenario.description }),
        ...(options.scenario.params && { params: options.scenario.params }),
    };
    const told = narrator(testInfo, {
        ...(origin && { origin, alsoTag: options.stampAlso }),
        ...(scenario && { scenario }),
        html: options.htmlMoments,
        mask: [options.mask, options.htmlMask].flatMap((each) => (Array.isArray(each) ? each : [each].filter((one) => new Masks(one)))),
        secrets: [...secretsOf(options.scenario?.value), ...fromEnvironment(namesSecret)],
        safeParams: options.safeParams,
        people: Object.keys(options.signedIn),
        ...(baseURL !== undefined && baseURL !== testInfo.project.use.baseURL && { address: baseURL }),
    });
    const home = testInfo.config.configFile ? dirname(testInfo.config.configFile) : process.cwd();
    const signIns = new SignedIn(browser, { baseURL, folder: join(home, ".auth") }, options.signedIn, told.guard, told.passwordsIn, told.signInFailed);
    told.hear(browser);
    let asked = false;
    let shown = options.shown;
    async function begin(name) {
        const state = await signIns.stateOf(name);
        // Playwright fills in everything the config's `use` says about a context.
        const context = await browser.newContext(state === undefined ? {} : { storageState: state });
        if (state !== undefined)
            told.signedIn(name, signIns.passwordOf(name));
        // A button that never comes should not use up the whole test. Loading a page may take longer.
        if (!limits.actionTimeout) {
            context.setDefaultTimeout(actionLimit);
            context.setDefaultNavigationTimeout(limits.navigationTimeout ?? 0);
        }
        context.once("page", (page) => {
            signIns.watchFirstLoad(name, page, told.startOver);
            if (options.videoFrom === "loaded")
                filmFromFirstLoad(page, told);
        });
        await told.watch(name, context, {
            shown: name === shown,
            film: { ...(options.recordingSize && { size: options.recordingSize }), late: options.videoFrom === "loaded" },
        });
        return { name, context };
    }
    function actor(name) {
        shown ??= name;
        let one = opened.get(name);
        if (!one) {
            one = begin(name);
            opened.set(name, one);
        }
        return one;
    }
    async function open(name) {
        if (typeof name !== "string" || name.trim() === "")
            throw new Error('actors.open takes a name for the person, such as actors.open("ada").');
        const meant = almost(name, Object.keys(options.signedIn));
        if (meant !== undefined)
            throw new Error(`Nobody in signedIn is called "${name}". Did you mean "${meant}"?`);
        const one = await actor(name);
        one.page ??= one.context.newPage();
        return one.page;
    }
    /** Whether the test is written with `proof`, also when it broke before it got one. */
    function isProof() {
        if (asked)
            return true;
        const body = testInfo.fn;
        return testInfo.errors.length > 0 && /^[^)]*\bproof\b/.test(String(body));
    }
    async function finish() {
        if (!isProof()) {
            for (const each of await Promise.allSettled(opened.values()))
                if (each.status === "fulfilled")
                    await each.value.context.close().catch(() => undefined);
            return told.drop();
        }
        const failure = await told.settle();
        if ((failure || testInfo.errors.length > 0) && testInfo.expectedStatus === "passed")
            for (const { name, minutes } of signIns.forget())
                told.signInWasOld(name, minutes);
        await told.hold();
        const all = await Promise.allSettled(opened.values());
        for (const each of all)
            if (each.status === "fulfilled")
                await each.value.context.close().catch(() => undefined);
        await told.finish(shown ?? "none");
        if (failure)
            throw failure;
        if (options.shown !== undefined && opened.size > 0 && !opened.has(options.shown)) {
            throw new Error(`The flow never opened "${options.shown}", whom shown names. It opened ${[...opened.keys()].map((each) => `"${each}"`).join(", ")}.`);
        }
    }
    return { get proof() { asked = true; return told.proof; }, actors: { open }, context: async () => (await actor(onlyActor)).context, finish };
}
/** A list as Playwright takes one that may not be taken apart: with its options after it. */
function theLongWay(value) {
    if (!Array.isArray(value))
        return value;
    const isWritten = value.length === 2 && Array.isArray(value[0]) && typeof value[1] === "object" && value[1] !== null && "option" in value[1];
    return isWritten ? value : [value, { option: true }];
}
/**
 * Playwright reads a list whose second entry is an object as a value with its options, and would drop
 * every mask but the first. So the lists of these options are given to it the long way.
 */
function withLists(original) {
    const { use, extend } = original;
    const written = (options) => (typeof options !== "object" || options === null ? options : Object.fromEntries(Object.entries(options).map(([name, value]) => [name, name === "mask" || name === "htmlMask" ? theLongWay(value) : value])));
    original.use = (options) => {
        // A mask with its name misspelt would hide nothing, and nobody would hear of it.
        if (typeof options === "object" && options !== null)
            checkSettings(Object.fromEntries(Object.entries(options).filter(([, value]) => !Array.isArray(value) && typeof value !== "function")), Object.keys(options));
        use(written(options));
    };
    original.extend = (...more) => withLists(extend(...more.map(written)));
    return original;
}
export const test = withLists(base.extend({
    shown: [undefined, { option: true }],
    recordingSize: [undefined, { option: true }],
    signedIn: [{}, { option: true }],
    stampTraces: [undefined, { option: true }],
    stampAlso: [[], { option: true }],
    videoFrom: ["loaded", { option: true }],
    htmlMoments: ["fails", { option: true }],
    mask: [[], { option: true }],
    htmlMask: [[], { option: true }],
    safeParams: [[], { option: true }],
    scenario: [undefined, { option: true }],
    async session({ browser, baseURL, actionTimeout, navigationTimeout, shown, recordingSize, signedIn, stampTraces, stampAlso, videoFrom, htmlMoments, mask, htmlMask, safeParams, scenario, }, use, testInfo) {
        const session = sessionOf(browser, baseURL, { shown, recordingSize, signedIn, stampTraces, stampAlso, videoFrom, htmlMoments, mask, htmlMask, safeParams, scenario }, { actionTimeout, navigationTimeout }, testInfo);
        await use(session);
        await session.finish();
    },
    async context({ session }, use) {
        await use(await session.context());
    },
    async page({ session, context: _ }, use) {
        await use(await session.actors.open(onlyActor));
    },
    async proof({ session }, use) {
        await use(session.proof);
    },
    async actors({ session }, use) {
        await use(session.actors);
    },
    async variant({ scenario }, use) {
        await use(scenario?.value);
    },
}));
function marked({ use, skip, fixme, fail, slow }) {
    if (use) {
        // A device names the browser it is of, and that can't change within a file. Its screen and touch can.
        const { defaultBrowserType: _, ...settings } = use;
        checkSettings(settings);
        // The config's recording has the shape of the config's window.
        test.use({ ...(settings.viewport && !("recordingSize" in settings) ? { recordingSize: settings.viewport } : {}), ...settings });
    }
    for (const [mark, why] of [["skip", skip], ["fixme", fixme], ["fail", fail], ["slow", slow]]) {
        if (why)
            test[mark](true, typeof why === "string" ? why : undefined);
    }
}
function claimed(place, only, claim, table, body, options) {
    const entries = Object.entries(table);
    if (entries.length === 0)
        throw new Error(`variations("${claim}") needs at least one entry.`);
    const wrong = misspeltField(options);
    if (wrong)
        throw new Error(`The options of variations("${claim}") have ${wrong[0]}. Did you mean ${wrong[1]}?`);
    const headings = new Map();
    for (const [name, value] of entries) {
        const heading = titleFieldOf(value) ?? titleOf(name);
        const twin = headings.get(heading);
        if (twin !== undefined)
            throw new Error(`Two entries of variations("${claim}") are both called "${heading}": ${twin} and ${name}. Give one another title.`);
        headings.set(heading, name);
        const slip = misspeltField(value);
        if (slip)
            throw new Error(`The entry "${name}" of variations("${claim}") has the field ${slip[0]}. Did you mean ${slip[1]}? Data of your own needs a name that is less like it.`);
    }
    calledAt(place, (only || options.only ? test.describe.only : test.describe))(claim, { ...(options.tag !== undefined && { tag: options.tag }), ...(options.annotation && { annotation: options.annotation }) }, () => {
        marked(options);
        for (const [name, value] of entries) {
            test.describe(() => {
                const description = descriptionOf(value);
                const title = titleFieldOf(value);
                const params = paramsOf(value);
                const own = choicesOf(value);
                marked(own);
                test.use({
                    scenario: {
                        group: claim,
                        name,
                        ...(options.description && { groupDescription: options.description.trim() }),
                        ...(title && { title }),
                        ...(description && { description }),
                        ...(params && { params }),
                        value,
                    },
                });
                const annotation = [
                    { type: variationMark, description: claim },
                    // One that is skipped never says these itself.
                    ...(title ? [{ type: variationTitle, description: title }] : []),
                    ...(description ? [{ type: variationSays, description }] : []),
                    ...[own.annotation ?? []].flat(),
                ];
                calledAt(place, (own.only ? test.only : test))(name, { ...(own.tag !== undefined && { tag: own.tag }), annotation }, body);
            });
        }
    });
}
/**
 * One claim, several variations of it: one test per entry of `table`, each with its own video,
 * grouped under `claim` in the player and summary. The body gets the entry as `variant`.
 *
 *     variations("a member pays for the Pro plan", {
 *       card: { description: "The member pays with a Visa test card. The plan turns to Pro.", method: "card" },
 *       paypal: { title: "Pay With PayPal", description: "…", method: "paypal" },
 *       phone: { description: "The same on a phone.", method: "card", use: devices["Pixel 7"] },
 *     }, async ({ actors, proof, variant }) => { … }, { description: "A member upgrades from Free to Pro." });
 *
 * Each entry's key is shown as a Title Case heading ("paypal" → "Paypal"), or its `title`. Its
 * `description` is plain-language text for the overview card; the options' `description` says what
 * the whole claim is. An entry, and the options, can also have what a test of Playwright's takes:
 * see `VariationOptions`. `variations.only` and `variations.skip` work as Playwright's do.
 */
export function variations(claim, table, body, options = {}) {
    claimed(callerOf(variations), false, claim, table, body, options);
}
variations.only = function only(claim, table, body, options = {}) {
    claimed(callerOf(only), true, claim, table, body, options);
};
variations.skip = function skip(claim, table, body, options = {}) {
    claimed(callerOf(skip), false, claim, table, body, { ...options, skip: options.skip || true });
};
