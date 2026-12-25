import { linkOf } from "./about.js";
import { beforeOf, changesOf, comparedText } from "./changes.js";
import { failedAt } from "./clock.js";
import { counted, headlineOf, headlinesOf, runFails, saidOf, verdicts, withoutRetries } from "./result.js";
import { shortVersionText, whereText } from "./version.js";
/** The checks of a proof that are listed before the rest is folded away. */
const mostOpen = 12;
/** Someone's words as they are: no formatting, and nobody and nothing on GitHub is called by them. */
export function plain(text) {
    return text
        .replace(/\s+/g, " ")
        .trim()
        .replace(/[\\`*_<>[\]|~]/g, "\\$&")
        .replace(/@(?=\w)/g, "@\u200b")
        .replace(/#(?=\d)/g, "#\u200b");
}
/** A line for each check, and why one didn't hold. */
function checksOf(flow) {
    const told = withoutRetries(flow.events).flatMap((event) => {
        if (event.kind === "check")
            return [`- ✓ ${plain(event.text)}`];
        if (event.kind === "fail")
            return [`- ✕ ${plain(event.text)}${event.why ? `: ${plain(event.why.sentence)}` : ""}`];
        return [];
    });
    const isTold = told.some((line) => line.startsWith("- ✕"));
    if (flow.error && verdicts[flow.verdict]?.fails !== false && !isTold)
        told.push(`- ✕ ${plain(flow.error)}`);
    if (told.length <= mostOpen)
        return told;
    const bad = told.filter((line) => line.startsWith("- ✕"));
    return [...bad, ...(bad.length > 0 ? [""] : []), "<details>", `<summary>All ${told.length} checks</summary>`, "", ...told, "", "</details>"];
}
function sectionOf(run, { flow, clip }) {
    const compared = comparedText(run.flows, flow);
    const { sign, label } = saidOf(flow);
    const at = verdicts[flow.verdict]?.fails ? failedAt(flow) : undefined;
    return [
        `#### ${sign} ${plain(flow.title)}`,
        "",
        `**${label}**${at === undefined ? "" : ` at ${at}`}${flow.scenario?.description ?? flow.description ? `. ${plain((flow.scenario?.description ?? flow.description))}` : ""}`,
        "",
        ...(compared === undefined ? [] : [plain(compared), ""]),
        // On a line of its own GitHub makes a player of it.
        ...(clip === undefined ? [] : [`![](./${clip})`, ""]),
        ...checksOf(flow),
        "",
        ...(flow.notCovered?.length ? [`**Not covered:** ${flow.notCovered.map(plain).join("; ")}`, ""] : []),
    ];
}
/** The proofs to say something about: what went wrong first, then what came out another way than before. */
export function inOrder(flows, all = flows) {
    const place = (flow) => {
        if ((verdicts[flow.verdict] ?? verdicts.failed).fails)
            return 0;
        const before = beforeOf(all, flow);
        if (before === undefined)
            return 3;
        return before.verdict !== flow.verdict ? 1 : changesOf(before, flow).lines.some((line) => /^(holds|new|gone)/.test(line)) ? 2 : 3;
    };
    return [...flows].sort((a, b) => place(a) - place(b));
}
/** What of the run a reader of these proofs alone would take for good, in sentences. */
export function untold(run, flows) {
    const rest = counted(run.flows).filter((flow) => !flows.includes(flow));
    const others = run.otherFailures ?? 0;
    return [
        ...(run.unfinished ? [`This run did not finish: ${run.unfinished.done} of ${run.unfinished.of} tests had ended.`] : []),
        ...(runFails(rest) ? [`Not all of this run is here. In the player ${rest.length === 1 ? "is one more proof" : `are ${rest.length} more proofs`}: ${headlineOf(rest)}.`] : []),
        ...(others > 0 ? [`${others} other ${others === 1 ? "test" : "tests"} failed in the same run.`] : []),
    ];
}
/** The comment, in Markdown. */
export function commentOf(run, proofs, { player, unsafeBecause }) {
    const { now, kept } = headlinesOf({ ...run, flows: proofs.map((each) => each.flow) });
    // What failed and what has a clip stands open, and so does everything when nothing has one.
    const isOpen = ({ flow, clip }) => clip !== undefined || (verdicts[flow.verdict] ?? verdicts.failed).fails;
    const folded = proofs.some(isOpen) ? proofs.filter((each) => !isOpen(each)) : [];
    const shown = proofs.filter((each) => !folded.includes(each));
    const others = counted(run.flows).length - proofs.length;
    const link = linkOf(run.link);
    const versions = [...new Set(proofs.map(({ flow }) => flow.recorded ?? run).map((at) => `${whereText(at, shortVersionText(at))}, ${at.startedAt.slice(0, 16).replace("T", " ")} UTC`))];
    return [
        `### ${now}${kept === undefined ? "" : ` · from earlier runs: ${kept}`}`,
        "",
        ...(run.title || link ? [[...(run.title ? [`**${plain(run.title)}**`] : []), ...(link ? [link.href] : [])].join(" · "), ""] : []),
        ...untold(run, proofs.map((each) => each.flow)).flatMap((each) => [`**${each}**`, ""]),
        ...(unsafeBecause === undefined ? [] : [`**The player is marked “not safe to send”.** Sent all the same: ${plain(unsafeBecause)}`, ""]),
        ...shown.flatMap((each) => sectionOf(run, each)),
        ...(folded.length > 0 ? ["<details>", `<summary>${folded.length} more ${folded.length === 1 ? "proof" : "proofs"}: ${headlineOf(folded.map((each) => each.flow))}</summary>`, "", ...folded.flatMap((each) => sectionOf(run, each)), "</details>", ""] : []),
        `Recorded in a real browser: ${versions.map(plain).join("; ")}.${others > 0 && !runFails(counted(run.flows).filter((flow) => !proofs.some((each) => each.flow === flow))) ? ` ${others} more ${others === 1 ? "proof is" : "proofs are"} in the player.` : ""}`,
        "",
        `The full player, with every step: ${player}`,
        "",
    ].join("\n");
}
/** The comment for a place that took no clips. */
export function withoutClips(comment, clips) {
    return clips.reduce((text, clip) => text.replace(`![](./${clip})`, `*The clip \`${clip}\` is not attached.*`), comment);
}
