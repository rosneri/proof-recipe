import { readFileSync, writeFileSync } from "node:fs";
/** The variable that names the file it is written to. */
export const listedFile = "PROOF_LISTED";
function patterns(given) {
    return [given].flat().map((each) => (typeof each === "string" ? each : { source: each.source, flags: each.flags }));
}
/** Several servers are only told to Playwright's own parts, or else by the text of the config. */
function startsSome(config) {
    const inner = Object.getOwnPropertySymbols(config).map((each) => config[each]?.webServers);
    if (inner.some(Array.isArray))
        return inner.some((each) => Array.isArray(each) && each.length > 0);
    return config.configFile !== undefined && /\bwebServer\b/.test(readFileSync(config.configFile, "utf8"));
}
/** Whether the browser is told to reach addresses otherwise than by asking the network. */
function byProxy({ proxy, launchOptions }) {
    return Boolean(proxy ?? launchOptions?.proxy) || (launchOptions?.args ?? []).some((each) => /^--(proxy|host-(resolver-)?rules)/.test(each));
}
export default class Lister {
    onBegin(config) {
        // A server that some project starts by itself is of a newer Playwright, which has an empty list for none.
        const starts = (each) => [each.webServer ?? []].flat().length > 0;
        const listed = {
            startsApp: starts(config) || config.projects.some(starts) || startsSome(config),
            ...(config.globalSetup && { setsUp: true }),
            projects: config.projects.map(({ name, testDir, use, testMatch, testIgnore }) => ({
                name,
                folder: testDir,
                ...(use.baseURL !== undefined && { address: use.baseURL }),
                ...(byProxy(use) && { byProxy: true }),
                matches: patterns(testMatch),
                ignores: patterns(testIgnore),
            })),
        };
        writeFileSync(process.env[listedFile], JSON.stringify(listed));
    }
    printsToStdio() {
        return true;
    }
}
