import { saidOf, withoutRetries } from "./result.js";
import { shortVersionText } from "./version.js";
function checksOf(flow) {
    const counting = new Set(withoutRetries(flow.events));
    return flow.events.flatMap((event, index) => ((event.kind === "check" || (event.kind === "fail" && !event.outside)) && counting.has(event) ? [{ text: event.text, index, held: event.kind === "check" }] : []));
}
/** The longest run of steps both have in the same order, with what only one has between them. */
function sideBySide(before, now) {
    const longest = Array.from({ length: before.length + 1 }, () => Array(now.length + 1).fill(0));
    for (let a = before.length - 1; a >= 0; a -= 1) {
        for (let b = now.length - 1; b >= 0; b -= 1)
            longest[a][b] = before[a] === now[b] ? longest[a + 1][b + 1] + 1 : Math.max(longest[a + 1][b], longest[a][b + 1]);
    }
    const rows = [];
    let a = 0;
    let b = 0;
    while (a < before.length || b < now.length) {
        if (a < before.length && b < now.length && before[a] === now[b])
            rows.push([a++, b++]);
        else if (b >= now.length || (a < before.length && longest[a + 1][b] >= longest[a][b + 1]))
            rows.push([a++, null]);
        else
            rows.push([null, b++]);
    }
    return rows;
}
function stepsOf(flow) {
    return flow.events.flatMap(({ kind, text }, index) => (kind === "step" ? [{ text, index }] : []));
}
export function changesOf(before, now) {
    const [was, is] = [saidOf(before), saidOf(now)];
    const old = checksOf(before);
    const fresh = checksOf(now);
    // A loop gives many checks one name: the second goes with the second.
    const pairs = new Map();
    const left = [...old];
    for (const check of fresh) {
        const at = left.findIndex((each) => each.text === check.text);
        if (at >= 0)
            pairs.set(check, left.splice(at, 1)[0]);
    }
    const steps = sideBySide(stepsOf(before).map((step) => step.text), stepsOf(now).map((step) => step.text));
    // A recording that broke off never came to what is after that, so nobody can say of it that it is new. What the
    // other one has before something that both have is another matter: this one went past it.
    const brokeOff = (flow) => ["failed", "stopped", "unrun", "skipped", "known"].includes(flow.verdict);
    const both = [
        ...[...pairs].map(([is, was]) => [was.index, is.index]),
        ...steps.flatMap(([a, b]) => (a === null || b === null ? [] : [[stepsOf(before)[a].index, stepsOf(now)[b].index]])),
    ];
    const last = (side) => Math.max(-1, ...both.map((each) => each[side]));
    const isNew = (index) => !brokeOff(before) || index < last(1);
    const isGone = (index) => !brokeOff(now) || index < last(0);
    const added = fresh.filter((check) => !pairs.has(check));
    const [maybeNew, maybeGone] = ["new, or not reached before", "gone, or not reached now"];
    const holds = fresh.filter((check) => check.held && pairs.get(check)?.held === false);
    // What a proof from before 1.0.0 says held may not have.
    const fails = before.old ? [] : fresh.filter((check) => !check.held && pairs.get(check)?.held === true);
    const times = (checks, text) => checks.filter((each) => each.text === text).length;
    const nameOf = ({ text }) => (times(old, text) > 0 && times(fresh, text) > 0 && times(old, text) !== times(fresh, text) ? `${text} (${times(old, text)} before, ${times(fresh, text)} now)` : text);
    const line = (label, checks) => (checks.length === 0 ? [] : [`${label}: ${[...new Set(checks.map(label.startsWith("holds") || label.startsWith("fails") ? (each) => each.text : nameOf))].join("; ")}`]);
    const lines = [
        ...line("holds now", holds),
        ...line("fails now", fails),
        ...line("new", added.filter((each) => isNew(each.index))),
        ...line(maybeNew, added.filter((each) => !isNew(each.index))),
        ...line("gone", left.filter((each) => isGone(each.index))),
        ...line(maybeGone, left.filter((each) => !isGone(each.index))),
    ];
    const marked = (checks, word) => Object.fromEntries(checks.map(({ index }) => [index, typeof word === "string" ? word : word(index)]));
    const nowSaid = `${is.label.charAt(0).toLowerCase()}${is.label.slice(1)} now`;
    return {
        said: before.old ? `Made before 1.0.0, when a check that was false could look proved, and ${nowSaid}` : was.label === is.label ? `${was.label} before and now` : `${was.label} before, ${nowSaid}`,
        steps,
        missing: steps.map(([a, b]) => {
            const text = a === null ? stepsOf(now)[b].text : stepsOf(before)[a].text;
            // Of two steps that changed places, only one can stand beside itself.
            if (steps.some((row) => (a === null ? row[1] === null && stepsOf(before)[row[0]].text === text : row[0] === null && stepsOf(now)[row[1]].text === text)))
                return `At another place ${a === null ? "before" : "now"}`;
            if (a === null)
                return isNew(stepsOf(now)[b].index) ? "No such step before" : "Not reached before, or no such step";
            if (b === null)
                return isGone(stepsOf(before)[a].index) ? "No such step now" : "Not reached now, or no such step";
            return null;
        }),
        before: marked(left, (index) => (isGone(index) ? "gone" : maybeGone)),
        now: { ...marked(added, (index) => (isNew(index) ? "new" : maybeNew)), ...marked(holds, "failed before"), ...marked(fails, "held before") },
        lines: lines.length > 0 ? lines : [fresh.length === 0 ? "no checks" : "the same checks came out the same"],
    };
}
/** What is different from the version before, in one line, for a proof that has it beside it. */
export function comparedText(flows, flow) {
    const before = beforeOf(flows, flow);
    if (before === undefined)
        return undefined;
    const { said, lines } = changesOf(before, flow);
    return `${said}${before.recorded === undefined ? "" : ` (before: ${shortVersionText(before.recorded)}, ${before.recorded.against})`}: ${lines.join(". ")}`;
}
/** The recording of a proof on the version before, when the player keeps one. It stands right after the proof. */
export function beforeOf(flows, flow) {
    for (let at = flows.indexOf(flow) + 1; at > 0 && at < flows.length && flows[at].triedAgain; at += 1)
        if (flows[at].before)
            return flows[at];
    return undefined;
}
