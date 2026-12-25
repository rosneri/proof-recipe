import { basename } from "node:path";
import { verdictOf, withoutRetries, type Ended } from "./result.js";
import type { ProofEvent, ProofRecord, ProvenFlow, RunStamp, Verdict } from "./types.js";
import { whyOf } from "./why.js";

function two(value: number): string {
  return String(value).padStart(2, "0");
}

/** "2026-01-03-0905-staging-checkout": in order of time, and said what of. */
export function runFolderName(startedAt: Date, against: string, about: string): string {
  const day = `${startedAt.getFullYear()}-${two(startedAt.getMonth() + 1)}-${two(startedAt.getDate())}`;
  return `${day}-${two(startedAt.getHours())}${two(startedAt.getMinutes())}-${against}${about === "" ? "" : `-${about}`}`;
}

/** What a run is of, for the name of its folder: its title, its one flow, or how many there are. */
export function aboutRun(title: string | undefined, flows: string[]): string {
  if (title !== undefined) return title.toLowerCase().slice(0, 50);
  const all: string[] = [...new Set(flows)];
  return all.length === 1 ? all[0]! : all.length === 0 ? "" : `${all.length}-flows`;
}

export function flowName(specFile: string): string {
  return basename(specFile).replace(/\.proof\.[cm]?[jt]sx?$/, "");
}

export interface Ending extends Omit<Ended, "events"> {
  id?: string;
  /** Where it ran, when that isn't where the run did. */
  recorded?: RunStamp;
  flow: string;
  title: string;
  description?: string;
  project: string;
  /** What Playwright says went wrong, when the recording doesn't. */
  error?: string;
  /** Why it was skipped or never started. */
  reason?: string;
  /** What it is known to fail for, in the test's own words. */
  known?: string;
  /** Which try this is, counted from 1. */
  tries?: number;
  /** It was tried again after this. */
  triedAgain?: boolean;
  record: ProofRecord;
  video?: string;
  extraVideos: string[];
  searched?: ProvenFlow["searched"];
  /** The command that records it again. */
  again?: string;
}

/** The whole error is worth a click only when it is more than the sentence. */
function saysMore(full: string, sentence: string): boolean {
  const words = (text: string): string => text.replace(/^Error: /, "").replace(/\W+/g, " ").trim().toLowerCase();
  return !words(sentence).includes(words(full));
}

/** Whether the app itself went away meanwhile, so that whatever failed failed for that. */
function isGone({ problems = [], visits = [] }: ProofRecord): boolean {
  const hosts = new Set(visits.flatMap(({ url }) => (/^https?:/.test(url) && URL.canParse(url) ? [new URL(url).host] : [])));
  return problems.some(({ kind, text }) => {
    const [, address] = /^\w+ (\S+): ERR_CONNECTION_(?:REFUSED|RESET|CLOSED)$/.exec(text) ?? [];
    return kind === "failed request" && address !== undefined && (address.startsWith("/") || hosts.has(address.split("/")[0]!));
  });
}

/** One plain sentence about why a proof is not proved, and the whole error behind it. */
function reasonOf(ending: Ending, verdict: Verdict): Pick<ProvenFlow, "error" | "errorFull"> {
  const failed: ProofEvent | undefined = withoutRetries(ending.record.events).find((event) => event.kind === "fail");
  if (verdict === "skipped" || verdict === "unrun") return { error: ending.reason ?? (verdict === "skipped" ? "No reason given." : "It never started.") };
  if (verdict === "unchecked") return { error: "The proof has no checks, so nothing was proved." };
  if (verdict === "stopped") return { error: "The run was cut off before the proof ended." };
  if (verdict === "failed" && ending.expected === "failed" && ending.status === "passed") {
    return { error: "It is marked as a known failure, but every check held. Remove the mark (test.fail)." };
  }
  if (!failed) {
    const why = whyOf(ending.error ?? "It failed without a message.");
    return { error: why.sentence, ...(saysMore(why.full, why.sentence) && { errorFull: why.full }) };
  }
  const sentence: string = failed.why?.sentence ?? failed.text;
  const old: string = (ending.record.oldSignIns ?? []).map(({ actor, minutes }) => ` ${actor} came in with a sign-in kept from ${minutes < 1 ? "just before" : `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`}: if the app has forgotten it, running again helps, because the next run makes a new one.`).join("");
  const gone: string = isGone(ending.record) ? "The app stopped answering while this ran. " : "";
  const said: string = `${gone}${failed.outside ? sentence : failed.why ? `“${failed.text}” did not hold. ${sentence}` : sentence}${old}`;
  if (verdict === "known" && ending.known !== undefined) return { error: `${ending.known} ${said}`, ...(failed.why && { errorFull: failed.why.full }) };
  return {
    error: verdict === "failed" && ending.expected === "failed" ? `It is marked as a known failure, but it broke outside a check. ${said}` : said,
    ...(failed.why && saysMore(failed.why.full, said) && { errorFull: failed.why.full }),
  };
}

export function provenFlow(ending: Ending): ProvenFlow {
  const { record } = ending;
  const verdict: Verdict = verdictOf({ status: ending.status, expected: ending.expected, events: record.events, ...(ending.error !== undefined && { error: ending.error }) });
  const failed: ProofEvent | undefined = withoutRetries(record.events).find((event) => event.kind === "fail");
  const at: number | undefined = verdict === "proved" || verdict === "skipped" ? undefined : (failed?.at ?? record.events.at(-1)?.at);
  return {
    ...(ending.id !== undefined && { id: ending.id }),
    flow: ending.flow,
    title: ending.title,
    ...(ending.description !== undefined && { description: ending.description }),
    ...(record.loadSeconds !== undefined && { loadSeconds: record.loadSeconds }),
    project: ending.project,
    verdict,
    ...(ending.tries !== undefined && ending.tries > 1 && { tries: ending.tries }),
    ...(ending.triedAgain && { triedAgain: true as const, tries: ending.tries ?? 1 }),
    ...(at !== undefined && { failedAt: at }),
    ...(verdict !== "proved" && reasonOf(ending, verdict)),
    ...(ending.video !== undefined && { video: ending.video }),
    extraVideos: ending.extraVideos,
    ...(record.clips && { clips: record.clips, cuts: record.cuts ?? [] }),
    ...(record.touches && { touches: record.touches }),
    ...(record.zeroAt !== undefined && { zeroAt: record.zeroAt }),
    events: record.events,
    trail: [...(record.lane ?? [])],
    trailRead: false,
    actors: record.actors,
    shown: record.shown,
    visits: record.visits ?? [],
    ...(record.carries && { carries: record.carries }),
    ...(ending.searched && { searched: ending.searched }),
    ...(record.untagged && { untagged: record.untagged }),
    ...(record.notCovered && { notCovered: record.notCovered }),
    ...(record.problems && { problems: record.problems }),
    ...(record.scenario && { scenario: record.scenario }),
    ...(ending.recorded && { recorded: ending.recorded }),
    ...(ending.again !== undefined && { again: ending.again }),
  };
}
