import { test as base, } from "@playwright/test";
import { existsSync } from "node:fs";
import { narrator } from "./narrator.js";
import { descriptionOf, paramsOf, titleFieldOf } from "./scenarios.js";
export { expect } from "@playwright/test";
export { recordName } from "./narrator.js";
function sessionOf(browser, contextOptions, options, testInfo) {
    const opened = [];
    const origin = options.stampTraces && contextOptions.baseURL
        ? new URL(contextOptions.baseURL).origin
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
        ...(origin && { origin }),
        ...(scenario && { scenario }),
        html: options.htmlMoments,
        mask: options.htmlMask,
    });
    let shown = options.shown;
    async function open(name) {
        const already = opened.find((each) => each.name === name);
        if (already)
            return already.page;
        const state = options.signedIn[name];
        if (state !== undefined && !existsSync(state)) {
            throw new Error(`No saved sign-in for "${name}" at ${state}: run the setup project first.`);
        }
        const context = await browser.newContext({
            ...contextOptions,
            ...(state !== undefined && { storageState: state }),
            recordVideo: {
                dir: testInfo.outputDir,
                ...(options.recordingSize && { size: options.recordingSize }),
            },
        });
        shown ??= name;
        await told.watch(name, context, { shown: name === shown });
        const page = await context.newPage();
        opened.push({ name, context, page });
        return page;
    }
    async function finish() {
        await told.hold();
        for (const each of opened) {
            await each.context.close();
            const video = await each.page.video()?.path();
            if (video) {
                await testInfo.attach(`${each.name}.webm`, { path: video, contentType: "video/webm" });
            }
        }
        await told.finish(shown ?? "none");
    }
    return { proof: told.proof, actors: { open }, finish };
}
export const test = base.extend({
    shown: [undefined, { option: true }],
    recordingSize: [undefined, { option: true }],
    signedIn: [{}, { option: true }],
    stampTraces: [true, { option: true }],
    htmlMoments: ["fails", { option: true }],
    htmlMask: [[], { option: true }],
    scenario: [undefined, { option: true }],
    async session({ browser, baseURL, viewport, locale, timezoneId, colorScheme, isMobile, hasTouch, userAgent, deviceScaleFactor, shown, recordingSize, signedIn, stampTraces, htmlMoments, htmlMask, scenario, }, use, testInfo) {
        const contextOptions = {
            baseURL,
            viewport,
            locale,
            timezoneId,
            colorScheme,
            isMobile,
            hasTouch,
            userAgent,
            deviceScaleFactor,
        };
        const session = sessionOf(browser, contextOptions, { shown, recordingSize, signedIn, stampTraces, htmlMoments, htmlMask, scenario }, testInfo);
        await use(session);
        await session.finish();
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
});
/**
 * One claim, several variations of it: one test per entry of `table`, each with its own video,
 * grouped under `claim` in the player and summary. The body gets the entry as `variant`.
 *
 *     variations("a member pays for the Pro plan", {
 *       card: { description: "The member pays with a Visa test card. The plan turns to Pro.", method: "card" },
 *       paypal: { title: "Pay With PayPal", description: "…", method: "paypal" },
 *     }, async ({ actors, proof, variant }) => { … }, { description: "A member upgrades from Free to Pro." });
 *
 * Each entry's key is shown as a Title Case heading ("paypal" → "Paypal"), or its `title`. Its
 * `description` is plain-language text for the overview card; the options' `description` says what
 * the whole claim is.
 */
export function variations(claim, table, body, options = {}) {
    const entries = Object.entries(table);
    if (entries.length === 0)
        throw new Error(`variations("${claim}") needs at least one entry.`);
    test.describe(claim, () => {
        for (const [name, value] of entries) {
            test.describe(() => {
                const description = descriptionOf(value);
                const title = titleFieldOf(value);
                const params = paramsOf(value);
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
                test(name, body);
            });
        }
    });
}
