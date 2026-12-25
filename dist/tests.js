import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { recordName } from "./parts.js";
/** Which tests of a run are proofs, and why one of them has nothing to show. */
/** The annotation on a test that `variations()` made. It says of which claim. */
export const variationMark = "variation of";
/** What a variation is called and what it is, for one that never ran. */
export const variationTitle = "variation title";
export const variationSays = "variation description";
/** The variation a test is, as its file says it. */
export function variationOf(test) {
    const group = claimOf(test);
    const said = (type) => test.annotations.find((each) => each.type === type)?.description;
    const title = said(variationTitle);
    const description = said(variationSays);
    return group === undefined ? undefined : { group, name: test.title, ...(title !== undefined && { title }), ...(description !== undefined && { description }) };
}
/** Why it is marked to fail, as a sentence. */
export function knownFor(test) {
    const said = [...test.annotations, ...test.results.flatMap((result) => result.annotations ?? [])].find((each) => each.type === "fail" && each.description)?.description;
    return said === undefined ? undefined : sentence(said);
}
export function claimOf(test) {
    return test.annotations.find((each) => each.type === variationMark)?.description;
}
/** The spec file a test is written in. */
export function specFileOf(test) {
    let suite = test.parent;
    while (suite && suite.type !== "file")
        suite = suite.parent;
    return suite?.location?.file ?? test.location.file;
}
const sources = new Map();
function linesOf(file) {
    let lines = sources.get(file);
    if (!lines) {
        try {
            lines = readFileSync(file, "utf8").split("\n");
        }
        catch {
            lines = [];
        }
        sources.set(file, lines);
    }
    return lines;
}
/**
 * A test is a proof when it left a record, or, for one that never got that far, when it is written
 * with `proof`. `all` tells where the next test in the file begins, and `recorded` which ones left a
 * record in the run folder.
 */
export function isProof(test, all, recorded = new Set()) {
    if (recorded.has(test))
        return true;
    if (test.results.some((result) => result.attachments.some((each) => each.name === recordName)))
        return true;
    // It ran to its end without ever asking for `proof`.
    if (test.results.some((result) => result.status === "passed"))
        return false;
    const file = specFileOf(test);
    if (claimOf(test) !== undefined || test.location.file !== file)
        return true;
    const next = Math.min(...all.filter((other) => other.location.file === file && other.location.line > test.location.line).map((other) => other.location.line), Number.POSITIVE_INFINITY);
    const written = linesOf(file)
        .slice(test.location.line - 1, next - 1)
        .join("\n")
        // A title can have any word in it.
        .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, "");
    if (/\bproof\b/.test(written))
        return true;
    // Its body is a function from elsewhere: test("…", renames).
    return !/=>|\bfunction\b|\basync\b/.test(written) && [file, ...importedBy(file)].some((each) => /\bproof\b/.test(linesOf(each).join("\n")));
}
/** The files next to it that a spec file takes things from. */
function importedBy(file) {
    return linesOf(file).flatMap((line) => {
        const from = /(?:from|require\(|import\()\s*["'](\.[^"']+)["']/.exec(line)?.[1];
        if (from === undefined)
            return [];
        const path = resolve(dirname(file), from);
        const bare = path.replace(/\.[cm]?js$/, "");
        return [path, ...[".ts", ".tsx", ".mts", ".js", ".mjs", "/index.ts", "/index.js"].map((end) => `${bare}${end}`)].filter((each) => existsSync(each) && statSync(each).isFile()).slice(0, 1);
    });
}
/** What the test says about being skipped, or what kept it from starting. */
export function reasonOf(test, { all, ended, maxFailures }) {
    const marks = [...test.annotations, ...test.results.flatMap((result) => result.annotations ?? [])];
    const skipped = marks.find((each) => each.type === "skip" || each.type === "fixme");
    if (skipped)
        return skipped.description ? sentence(skipped.description) : skipped.type === "fixme" ? "Marked as not working yet (fixme)." : undefined;
    const failed = all.filter((each) => each.results.length > 0 && each.outcome() === "unexpected");
    const needs = test.parent.project()?.dependencies ?? [];
    const setup = failed.find((each) => needs.includes(each.parent.project()?.name ?? ""));
    if (setup)
        return `The setup before it failed: ${setup.title}.`;
    if (ended === "interrupted")
        return "The run was stopped before it started.";
    if (ended === "timedout")
        return "The run ran out of time before it started.";
    if (maxFailures > 0 && failed.length >= maxFailures)
        return `The run stops after ${maxFailures === 1 ? "the first failure" : `${maxFailures} failures`}.`;
    // One that failed and passed on its next try still stopped the tests after it the first time.
    const before = all.filter((each) => each !== test && each.parent === test.parent && each.results.some((result) => result.status === "failed" || result.status === "timedOut")).at(-1);
    if (before)
        return `A test before it in the same group failed: ${before.title}.`;
    return undefined;
}
function sentence(text) {
    const trimmed = text.trim();
    return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}
