import { readFileSync } from "node:fs";
import { join } from "node:path";
import { looksRandom } from "./address.js";
import { hideable, Hidden, ownFields } from "./hidden.js";
import { writeWhole } from "./media.js";
const labels = {
    title: "its title",
    description: "its description",
    scenario: "its variation",
    error: "why it failed",
    errorFull: "the full error",
    problems: "what the app reported",
    visits: "the addresses it visited",
    notCovered: "what it doesn't cover",
    id: "its title",
};
/** What a person reads of some data: not its file names, times and ids. */
function textIn(data) {
    return JSON.stringify(data, (key, value) => (ownFields.has(key) && typeof value !== "object" ? undefined : value)) ?? "";
}
/** Every text a proof puts into the player, except its saved pages. */
export function placesOf(flow) {
    const { events, trail, carries: _, found: __, lookLike: ___, recorded: ____, ...rest } = flow;
    return [
        ...events.map((event) => ({ text: textIn(event), where: `the ${event.kind} at ${event.at.toFixed(1)} s` })),
        ...trail.map((row) => ({ text: textIn(row), where: `the server lane's row ${row.name.length > 40 ? `${row.name.slice(0, 40)}…` : row.name}` })),
        ...Object.entries(rest).map(([key, value]) => ({ text: textIn(value), where: labels[key] ?? "its data" })),
    ];
}
function escaped(text) {
    return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
export function unescaped(text) {
    return text.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&#39;", "'").replaceAll("&amp;", "&");
}
/** A value inside base64 reads three ways, by where it starts. Its first and last letters depend on what is beside it. */
function inBase64(value) {
    if (value.length < 12)
        return [];
    return [0, 1, 2].map((shift) => {
        const all = Buffer.concat([Buffer.alloc(shift), Buffer.from(value)]).toString("base64").replace(/=+$/, "");
        return all.slice(shift === 0 ? 0 : 4, all.length - 1);
    });
}
function formsOf(value) {
    return [...new Set([value, escaped(value), JSON.stringify(value).slice(1, -1), encodeURIComponent(value), ...inBase64(value)])];
}
function listed(found) {
    return [...found].map(([name, where]) => ({ name, where: [...where] }));
}
/** Where the run's own secrets stand. It names them and never repeats them. */
export function findKnown(places, known) {
    const found = new Map();
    for (const { value, name, kind } of known) {
        // One too short to hide would be found everywhere. The list of contents names it.
        if (kind === "hidden" && !hideable(value))
            continue;
        const forms = formsOf(value);
        for (const { text, where } of places)
            if (forms.some((form) => text.includes(form)))
                found.set(name, (found.get(name) ?? new Set()).add(where));
    }
    return listed(found);
}
const shapes = [
    ["a JSON web token", /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/],
    ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
    ["a GitHub token", /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,})/],
    ["a Stripe key", /\b[srp]k_(live|test)_[A-Za-z0-9]{16,}/],
    ["a Slack token", /\bxox[abprse]-[A-Za-z0-9-]{10,}/],
    ["an AWS key", /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
    ["a Google key", /\bAIza[\w-]{35}/],
    ["an API key", /\bsk-[A-Za-z0-9_-]{24,}/],
    ["a bearer token", /\bbearer\s+[\w.~+/-]{20,}/i],
];
/** Words that only look like a token. Ids are long too, so what is told is where to look, no more. */
export function findShaped(places) {
    const found = new Map();
    const add = (name, where) => void found.set(name, (found.get(name) ?? new Set()).add(where));
    for (const { text, where } of places) {
        let left = text;
        for (const [name, shape] of shapes) {
            if (!shape.test(left))
                continue;
            add(name, where);
            left = left.replace(new RegExp(shape.source, `g${shape.flags}`), " ");
        }
        // Many ids are long and random too. Those of a token have capitals, small letters and digits.
        if ((left.match(/[A-Za-z0-9_-]{24,}/g) ?? []).some((word) => /[a-z]/.test(word) && /[A-Z]/.test(word) && /\d/.test(word) && looksRandom(word)))
            add("a long random value", where);
    }
    return listed(found);
}
/** What a saved page shows and holds in its fields, without its styles, pictures and markup. */
export function readable(html) {
    const fields = [...html.matchAll(/\s(?:value|placeholder|title|alt|label|content)="([^"]*)"/g)].map((each) => each[1]);
    // A page inside a frame is written into the frame's own tag.
    const frames = [...html.matchAll(/\ssrcdoc="([^"]*)"/g)].map((each) => readable(unescaped(each[1])));
    return `${html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<(?:"[^"]*"|'[^']*'|[^>"'])*>/g, " ")} ${frames.join(" ")} ${fields.join(" ")}`.replace(/data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+/g, " ");
}
/** The words of a page as they stand beside each other, for a value that is split over elements. */
function joined(html) {
    return html.replace(/<(style|script)\b[\s\S]*?<\/\1\s*>/gi, " ").replace(/<(?:"[^"]*"|'[^']*'|[^>"'])*>/g, "");
}
/** The proof with what is found in it added to what was known to be there. */
export function lookedThrough(flow, pageOf, known, harmless = []) {
    const pages = flow.events.flatMap((event) => {
        if (event.html === undefined)
            return [];
        const html = pageOf(event.html);
        return [{ text: `${html}\n${joined(html)}`, where: `the page saved at ${event.at.toFixed(1)} s` }];
    });
    const already = new Set((flow.found ?? []).map((each) => each.name));
    const more = findKnown([...placesOf(flow), ...pages], known).filter((each) => !already.has(each.name));
    if (more.length === 0)
        return flow;
    return { ...flow, found: [...(flow.found ?? []), ...more.map((each) => (harmless.includes(each.name) ? { ...each, harmless: true } : each))] };
}
/**
 * Searches a whole run: its texts, and its saved pages in `folder`. The pages are cleaned of the
 * hidden values first, as the texts have been.
 */
export function searched(folder, run, known, harmless = []) {
    const called = (each) => (harmless.includes(each.name) ? { ...each, harmless: true } : each);
    const hidden = new Hidden(known.filter((each) => each.kind === "hidden"));
    const about = textIn([run.against, run.baseUrl, run.commitNote]);
    return {
        ...run,
        flows: run.flows.map((flow, index) => {
            const pages = flow.events.flatMap((event) => {
                if (event.html === undefined)
                    return [];
                try {
                    const path = join(folder, event.html);
                    const before = readFileSync(path, "utf8");
                    const html = hidden.html(before);
                    if (html !== before)
                        writeWhole(path, html);
                    return [{ text: html, where: `the page saved at ${event.at.toFixed(1)} s` }];
                }
                catch {
                    return [];
                }
            });
            const texts = [...placesOf(flow), ...(index === 0 ? [{ text: about, where: "the top of the player" }] : [])];
            const found = findKnown([...texts, ...pages.map((page) => ({ ...page, text: `${page.text}\n${joined(page.text)}` }))], known);
            for (const { name, where } of flow.carries?.onScreen ?? []) {
                const known = found.find((each) => each.name === name);
                if (known)
                    known.where.push(...where);
                else
                    found.push({ name, where });
            }
            const lookLike = findShaped([...texts, ...pages.map((page) => ({ ...page, text: readable(page.text) }))]);
            return { ...flow, ...(found.length > 0 && { found: found.map(called) }), ...(lookLike.length > 0 && { lookLike: lookLike.map(called) }) };
        }),
    };
}
