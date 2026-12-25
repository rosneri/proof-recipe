import { linkOf } from "./about.js";
import { failedAt } from "./clock.js";
import { counted, headlineOf, headlinesOf, saidOf, verdicts, withoutRetries } from "./result.js";
import type { ProofRun, ProvenFlow } from "./types.js";
import { shortVersionText, whereText } from "./version.js";

/** What a proof says on a pull request: the result, a clip, the checks, and what isn't covered. */

/** A proof on a pull request, and the file of its clip or picture in the same folder. */
export interface OnPullRequest {
  flow: ProvenFlow;
  clip?: string;
}

export interface CommentOptions {
  /** Where the whole player is, as an address or in words. */
  player: string;
  /** Why it is sent though it is marked "not safe to send". */
  unsafeBecause?: string;
}

/** The checks of a proof that are listed before the rest is folded away. */
const mostOpen = 12;

/** Someone's words as they are: no formatting, and nobody and nothing on GitHub is called by them. */
export function plain(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\\`*_<>[\]|~]/g, "\\$&")
    .replace(/@(?=\w)/g, "@\u200b")
    .replace(/#(?=\d)/g, "#\u200b");
}

/** A line for each check, and why one didn't hold. */
function checksOf(flow: ProvenFlow): string[] {
  const told: string[] = withoutRetries(flow.events).flatMap((event) => {
    if (event.kind === "check") return [`- ✓ ${plain(event.text)}`];
    if (event.kind === "fail") return [`- ✕ ${plain(event.text)}${event.why ? `: ${plain(event.why.sentence)}` : ""}`];
    return [];
  });
  const isTold: boolean = told.some((line) => line.startsWith("- ✕"));
  if (flow.error && verdicts[flow.verdict]?.fails !== false && !isTold) told.push(`- ✕ ${plain(flow.error)}`);
  if (told.length <= mostOpen) return told;
  const bad: string[] = told.filter((line) => line.startsWith("- ✕"));
  return [...bad, ...(bad.length > 0 ? [""] : []), "<details>", `<summary>All ${told.length} checks</summary>`, "", ...told, "", "</details>"];
}

function sectionOf({ flow, clip }: OnPullRequest): string[] {
  const { sign, label } = saidOf(flow);
  const at: string | undefined = verdicts[flow.verdict]?.fails ? failedAt(flow) : undefined;
  return [
    `#### ${sign} ${plain(flow.title)}`,
    "",
    `**${label}**${at === undefined ? "" : ` at ${at}`}${flow.scenario?.description ?? flow.description ? `. ${plain((flow.scenario?.description ?? flow.description)!)}` : ""}`,
    "",
    // On a line of its own GitHub makes a player of it.
    ...(clip === undefined ? [] : [`![](./${clip})`, ""]),
    ...checksOf(flow),
    "",
    ...(flow.notCovered?.length ? [`**Not covered:** ${flow.notCovered.map(plain).join("; ")}`, ""] : []),
  ];
}

/** The proofs to say something about, what went wrong first. */
export function inOrder(flows: ProvenFlow[]): ProvenFlow[] {
  const fails = (flow: ProvenFlow): number => ((verdicts[flow.verdict] ?? verdicts.failed).fails ? 0 : 1);
  return [...flows].sort((a, b) => fails(a) - fails(b));
}

/** The comment, in Markdown. */
export function commentOf(run: ProofRun, proofs: OnPullRequest[], { player, unsafeBecause }: CommentOptions): string {
  const { now, kept } = headlinesOf({ ...run, flows: proofs.map((each) => each.flow) });
  // What failed and what has a clip stands open, and so does everything when nothing has one.
  const isOpen = ({ flow, clip }: OnPullRequest): boolean => clip !== undefined || (verdicts[flow.verdict] ?? verdicts.failed).fails;
  const folded: OnPullRequest[] = proofs.some(isOpen) ? proofs.filter((each) => !isOpen(each)) : [];
  const shown: OnPullRequest[] = proofs.filter((each) => !folded.includes(each));
  const others: number = counted(run.flows).length - proofs.length;
  const link = linkOf(run.link);
  const versions: string[] = [...new Set(proofs.map(({ flow }) => flow.recorded ?? run).map((at) => `${whereText(at, shortVersionText(at))}, ${at.startedAt.slice(0, 16).replace("T", " ")} UTC`))];
  return [
    `### ${now}${kept === undefined ? "" : ` · from earlier runs: ${kept}`}`,
    "",
    ...(run.title || link ? [[...(run.title ? [`**${plain(run.title)}**`] : []), ...(link ? [link.href] : [])].join(" · "), ""] : []),
    ...(unsafeBecause === undefined ? [] : [`**The player is marked “not safe to send”.** Sent all the same: ${plain(unsafeBecause)}`, ""]),
    ...shown.flatMap(sectionOf),
    ...(folded.length > 0 ? ["<details>", `<summary>${folded.length} more ${folded.length === 1 ? "proof" : "proofs"}: ${headlineOf(folded.map((each) => each.flow))}</summary>`, "", ...folded.flatMap(sectionOf), "</details>", ""] : []),
    `Recorded in a real browser: ${versions.map(plain).join("; ")}.${others > 0 ? ` ${others} more ${others === 1 ? "proof is" : "proofs are"} in the player.` : ""}`,
    "",
    `The full player, with every step: ${player}`,
    "",
  ].join("\n");
}

/** The comment for a place that took no clips. */
export function withoutClips(comment: string, clips: string[]): string {
  return clips.reduce((text, clip) => text.replace(`![](./${clip})`, `*The clip \`${clip}\` is not attached.*`), comment);
}
