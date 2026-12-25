export const verdicts = {
    proved: { label: "Proved", sign: "✓", tone: "good", fails: false, counted: "proved" },
    failed: { label: "Failed", sign: "✕", tone: "bad", fails: true, counted: "failed" },
    stopped: { label: "Stopped", sign: "✕", tone: "bad", fails: true, counted: "stopped before the end" },
    unchecked: { label: "Nothing checked", sign: "○", tone: "none", fails: true, counted: "checked nothing" },
    unrun: { label: "Did not run", sign: "○", tone: "none", fails: true, counted: "did not run" },
    skipped: { label: "Skipped", sign: "–", tone: "none", fails: false, counted: "skipped" },
    known: { label: "Known failure", sign: "–", tone: "none", fails: false, counted: "failed as expected" },
};
/** A proof from before 1.0.0 may say "proved" about a check that was false, so it says neither. */
const fromBefore = { label: "Made before honest results", sign: "–", tone: "none", fails: false, counted: "made before honest results" };
const order = ["proved", "failed", "stopped", "unchecked", "unrun", "skipped", "known"];
export function saidOf(flow) {
    if (flow.old)
        return fromBefore;
    const said = verdicts[flow.verdict] ?? verdicts.failed;
    if (flow.verdict !== "proved" || (flow.tries ?? 1) < 2)
        return said;
    return { ...said, label: `Proved on ${flow.tries === 2 ? "the 2nd" : flow.tries === 3 ? "the 3rd" : `the ${flow.tries}th`} try` };
}
/** The proofs a run is counted by: an earlier try of the same proof is not one of them. */
export function counted(flows) {
    return flows.filter((flow) => flow.triedAgain !== true);
}
/** "4 proved, 1 did not run". */
export function headlineOf(flows) {
    const of = counted(flows);
    const parts = order.flatMap((verdict) => {
        const many = of.filter((flow) => !flow.old && flow.verdict === verdict).length;
        return many === 0 ? [] : [`${many} ${verdicts[verdict].counted}`];
    });
    const before = of.filter((flow) => flow.old).length;
    if (before > 0)
        parts.push(`${before} ${fromBefore.counted}`);
    if (parts.length === 0)
        return "No proofs";
    if (of.every((flow) => !flow.old && flow.verdict === "skipped"))
        return `Nothing was proved, ${parts.join(", ")}`;
    return parts.join(", ");
}
export function stampOf({ against, baseUrl, commit, commitNote, startedAt }) {
    return { against, baseUrl, commit, ...(commitNote !== undefined && { commitNote }), startedAt };
}
/** Whether an update left this proof in the player from an earlier run. */
export function isKept(flow, run) {
    return flow.recorded !== undefined && flow.recorded.startedAt !== run.startedAt;
}
/** What the newest run came to and, apart from it, the proofs kept from earlier ones. */
export function headlinesOf(run) {
    const all = counted(run.flows);
    const fresh = all.filter((flow) => !isKept(flow, run));
    if (fresh.length === 0 || fresh.length === all.length)
        return { now: headlineOf(all) };
    return { now: headlineOf(fresh), kept: headlineOf(all.filter((flow) => isKept(flow, run))) };
}
export function runFails(flows) {
    return counted(flows).some((flow) => !flow.old && (verdicts[flow.verdict] ?? verdicts.failed).fails);
}
/**
 * A check that failed and then held was being retried, and the last answer is the one. It is the same check when it
 * has the same name, page and step, and tests the same thing: a loop gives many checks one name.
 */
export function withoutRetries(events) {
    let step = "";
    const said = events.map((event) => (event.kind === "step" ? (step = event.text) : step));
    const isAgain = (failed, at, later, laterAt) => later.kind === "check" &&
        later.text === failed.text &&
        later.page === failed.page &&
        said[at] === said[laterAt] &&
        (failed.tested ?? []).every((each) => later.tested?.includes(each));
    return events.filter((event, at) => event.kind !== "fail" || !events.some((later, laterAt) => laterAt > at && isAgain(event, at, later, laterAt)));
}
/** What a proof without a single check fails with. */
export const nothingChecked = "This proof checks nothing, so nothing is proved.";
export function verdictOf({ status, expected, events, error }) {
    const checkFailed = events.some((event) => event.kind === "fail" && event.outside !== true);
    if (status === "unrun")
        return "unrun";
    if (status === "skipped")
        return expected === "skipped" ? "skipped" : "unrun";
    if (status === "interrupted")
        return "stopped";
    if (expected === "failed")
        return status === "failed" && checkFailed ? "known" : "failed";
    if (status === "failed" && error?.includes(nothingChecked) && !events.some((event) => event.kind === "fail"))
        return "unchecked";
    if (status !== "passed" || withoutRetries(events).some((event) => event.kind === "fail"))
        return "failed";
    return events.some((event) => event.kind === "check") ? "proved" : "unchecked";
}
