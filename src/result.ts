import type { ProofEvent, ProofRun, ProvenFlow, RunStamp, Verdict } from "./types.js";

/** What a proof came to, in the same words and colours everywhere it is shown. */

export interface Said {
  /** As it is written: "Proved", "Did not run". */
  label: string;
  sign: string;
  tone: "good" | "bad" | "none";
  /** Whether a run with it ends as failed. */
  fails: boolean;
  /** As it is counted: "2 did not run". */
  counted: string;
}

export const verdicts: Record<Verdict, Said> = {
  proved: { label: "Proved", sign: "✓", tone: "good", fails: false, counted: "proved" },
  failed: { label: "Failed", sign: "✕", tone: "bad", fails: true, counted: "failed" },
  stopped: { label: "Stopped", sign: "✕", tone: "bad", fails: true, counted: "stopped before the end" },
  unchecked: { label: "Nothing checked", sign: "○", tone: "none", fails: true, counted: "checked nothing" },
  unrun: { label: "Did not run", sign: "○", tone: "none", fails: true, counted: "did not run" },
  skipped: { label: "Skipped", sign: "–", tone: "none", fails: false, counted: "skipped" },
  known: { label: "Known failure", sign: "–", tone: "none", fails: false, counted: "failed as expected" },
};

/** A proof from before 1.0.0 may say "proved" about a check that was false, so it says neither. */
const fromBefore: Said = { label: "Made before honest results", sign: "–", tone: "none", fails: false, counted: "made before honest results" };

const order: Verdict[] = ["proved", "failed", "stopped", "unchecked", "unrun", "skipped", "known"];

export function saidOf(flow: Pick<ProvenFlow, "verdict" | "tries" | "old">): Said {
  if (flow.old) return fromBefore;
  const said: Said = verdicts[flow.verdict] ?? verdicts.failed;
  if (flow.verdict !== "proved" || (flow.tries ?? 1) < 2) return said;
  return { ...said, label: `Proved on ${flow.tries === 2 ? "the 2nd" : flow.tries === 3 ? "the 3rd" : `the ${flow.tries}th`} try` };
}

/** The proofs a run is counted by: an earlier try of the same proof is not one of them. */
export function counted(flows: ProvenFlow[]): ProvenFlow[] {
  return flows.filter((flow) => flow.triedAgain !== true);
}

/** "4 proved, 1 did not run". */
export function headlineOf(flows: ProvenFlow[]): string {
  const of: ProvenFlow[] = counted(flows);
  const parts: string[] = order.flatMap((verdict) => {
    const many: number = of.filter((flow) => !flow.old && flow.verdict === verdict).length;
    return many === 0 ? [] : [`${many} ${verdicts[verdict].counted}`];
  });
  const before: number = of.filter((flow) => flow.old).length;
  if (before > 0) parts.push(`${before} ${fromBefore.counted}`);
  if (parts.length === 0) return "No proofs";
  if (of.every((flow) => !flow.old && flow.verdict === "skipped")) return `Nothing was proved, ${parts.join(", ")}`;
  return parts.join(", ");
}

export function stampOf({ against, baseUrl, commit, commitNote, startedAt }: RunStamp): RunStamp {
  return { against, baseUrl, commit, ...(commitNote !== undefined && { commitNote }), startedAt };
}

/** Whether an update left this proof in the player from an earlier run. */
export function isKept(flow: ProvenFlow, run: Pick<ProofRun, "startedAt">): boolean {
  return flow.recorded !== undefined && flow.recorded.startedAt !== run.startedAt;
}

/** What the newest run came to and, apart from it, the proofs kept from earlier ones. */
export function headlinesOf(run: Pick<ProofRun, "flows" | "startedAt">): { now: string; kept?: string } {
  const all: ProvenFlow[] = counted(run.flows);
  const fresh: ProvenFlow[] = all.filter((flow) => !isKept(flow, run));
  if (fresh.length === 0 || fresh.length === all.length) return { now: headlineOf(all) };
  return { now: headlineOf(fresh), kept: headlineOf(all.filter((flow) => isKept(flow, run))) };
}

export function runFails(flows: ProvenFlow[]): boolean {
  return counted(flows).some((flow) => !flow.old && (verdicts[flow.verdict] ?? verdicts.failed).fails);
}

/**
 * A check that failed and then held was being retried, and the last answer is the one. It is the same check when it
 * has the same name, page and step, and tests the same thing: a loop gives many checks one name.
 */
export function withoutRetries(events: ProofEvent[]): ProofEvent[] {
  let step = "";
  const said: string[] = events.map((event) => (event.kind === "step" ? (step = event.text) : step));
  const isAgain = (failed: ProofEvent, at: number, later: ProofEvent, laterAt: number): boolean =>
    later.kind === "check" &&
    later.text === failed.text &&
    later.page === failed.page &&
    said[at] === said[laterAt] &&
    (failed.tested ?? []).every((each) => later.tested?.includes(each));
  return events.filter((event, at) => event.kind !== "fail" || !events.some((later, laterAt) => laterAt > at && isAgain(event, at, later, laterAt)));
}

export interface Ended {
  /** Playwright's own word for it, or "unrun" when the test never started. */
  status: "passed" | "failed" | "timedOut" | "skipped" | "interrupted" | "unrun";
  /** What the test was marked to do. */
  expected: "passed" | "failed" | "skipped";
  events: ProofEvent[];
  /** What Playwright says went wrong. */
  error?: string;
}

/** What a proof without a single check fails with. */
export const nothingChecked = "This proof checks nothing, so nothing is proved.";

export function verdictOf({ status, expected, events, error }: Ended): Verdict {
  const checkFailed: boolean = events.some((event) => event.kind === "fail" && event.outside !== true);
  if (status === "unrun") return "unrun";
  if (status === "skipped") return expected === "skipped" ? "skipped" : "unrun";
  if (status === "interrupted") return "stopped";
  if (expected === "failed") return status === "failed" && checkFailed ? "known" : "failed";
  if (status === "failed" && error?.includes(nothingChecked) && !events.some((event) => event.kind === "fail")) return "unchecked";
  if (status !== "passed" || withoutRetries(events).some((event) => event.kind === "fail")) return "failed";
  return events.some((event) => event.kind === "check") ? "proved" : "unchecked";
}
