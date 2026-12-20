import { test as base, } from "@playwright/test";
import { existsSync } from "node:fs";
import { narrator } from "./narrator.js";
export { expect } from "@playwright/test";
export { recordName } from "./narrator.js";
function sessionOf(browser, contextOptions, options, testInfo) {
    const opened = [];
    const origin = options.stampTraces && contextOptions.baseURL
        ? new URL(contextOptions.baseURL).origin
        : undefined;
    const told = narrator(testInfo, origin ? { origin } : {});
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
    async session({ browser, baseURL, viewport, locale, timezoneId, colorScheme, isMobile, hasTouch, userAgent, deviceScaleFactor, shown, recordingSize, signedIn, stampTraces, }, use, testInfo) {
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
        const session = sessionOf(browser, contextOptions, { shown, recordingSize, signedIn, stampTraces }, testInfo);
        await use(session);
        await session.finish();
    },
    async proof({ session }, use) {
        await use(session.proof);
    },
    async actors({ session }, use) {
        await use(session.actors);
    },
});
