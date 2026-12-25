import { comparedText } from "./changes.js";
import { failedAt } from "./clock.js";
import { contentsOf } from "./contents.js";
import { mermaidOf } from "./diagram.js";
import { counted, headlinesOf, saidOf, verdicts, withoutRetries } from "./result.js";
import { shownOf, titleOf, type Shown } from "./scenarios.js";
import type { ProofRun, ProvenFlow } from "./types.js";
import { versionText } from "./version.js";

/** Stands between what a person may write at the top of summary.md and what a run writes below it. */
export const notesEnd = "<!-- Notes above this line are kept when the player is updated. -->";

/** Where and when a proof ran, when that isn't what the top of the summary says, and what an update said about it. */
function apartOf(flow: ProvenFlow): string {
  const at = flow.recorded;
  return `${at ? ` Recorded against ${at.against}${at.baseUrl ? ` (${at.baseUrl})` : ""}, ${versionText(at)}, ${at.startedAt}.` : ""}${flow.note ? ` ${flow.note}` : ""}`;
}

function lineOf(flow: ProvenFlow, title: string = flow.title): string {
  const { sign, label } = saidOf(flow);
  const where: string = flow.failedAt === undefined || !verdicts[flow.verdict]?.fails ? "" : ` at ${failedAt(flow)}`;
  const start = `${sign} **${title}** (${flow.project}): ${label.charAt(0).toLowerCase()}${label.slice(1)}${where}.`;
  const again: string = flow.verdict === "proved" && flow.error ? ` ${flow.error}` : "";
  return `- ${start}${flow.verdict === "proved" ? again : ` ${flow.error ?? "No reason given."}`}${apartOf(flow)}`;
}

/** What stands under a proof's line: what held, what it doesn't show, and what the app did wrong. */
function detailsOf(flow: ProvenFlow, indent: string, all: ProvenFlow[]): string[] {
  const compared: string | undefined = comparedText(all, flow);
  const steps: number = flow.events.filter((event) => event.kind === "step").length;
  const held: string[] = withoutRetries(flow.events).filter((event) => event.kind === "check").map((event) => event.text);
  const fromTest: number = flow.trail.filter((row) => row.source === "test").length;
  const loose: number = flow.trail.filter((row) => row.matched === "time").length;
  const lane: string[] = [
    flow.trailRead ? `${flow.trail.length - fromTest - loose} ${flow.trailStandIn ? "made-up server rows (stand-in)" : "server actions"}` : (flow.trailFailed ?? "server not read"),
    ...(loose > 0 ? [`${loose} that may belong to another proof`] : []),
    ...(fromTest > 0 ? [`${fromTest} noted by the test`] : []),
    ...(flow.untagged?.length ? [`matched by time for ${flow.untagged.join("; ")}`] : []),
  ];
  if (flow.events.length === 0) return [];
  const lines: string[] = [
    ...(compared === undefined ? [] : [compared]),
    ...(held.length > 0 ? [`Held: ${held.join("; ")}`] : []),
    ...(flow.notCovered?.length ? [`Not covered: ${flow.notCovered.join("; ")}`] : []),
    ...(flow.problems?.length ? [`The app meanwhile: ${flow.problems.map((each) => `${each.text}${each.times ? ` (${each.times} times)` : ""}`).join("; ")}`] : []),
    `${steps} ${steps === 1 ? "step" : "steps"}, ${lane.join(", ")}`,
  ];
  return lines.map((line) => `${indent}- ${line}`);
}

/** The readable title, and the description when the test gave one: "Pay With PayPal: The member pays…". */
function variationTitle(flow: ProvenFlow): string {
  const scenario = flow.scenario;
  const title: string = scenario ? scenario.title ?? titleOf(scenario.name) : flow.title;
  return scenario?.description ? `${title}: ${scenario.description}` : title;
}

function linesOf(shown: Shown, all: ProvenFlow[]): string[] {
  if ("flow" in shown) return [lineOf(shown.flow), ...detailsOf(shown.flow, "  ", all)];
  const proved: number = shown.flows.filter((flow) => !flow.old && flow.verdict === "proved").length;
  const first: ProvenFlow | undefined = shown.flows[0];
  const forksAt: number | undefined = first?.scenario?.forksAt;
  const fork: string = forksAt === undefined ? "" : `, forking at step ${forksAt + 1}`;
  return [
    `- **${shown.group}** (${first?.project ?? "unknown"}): ${proved} of ${shown.flows.length} variations proved${fork}.`,
    ...shown.flows.flatMap((flow) => [`  ${lineOf(flow, variationTitle(flow))}`, ...detailsOf(flow, "    ", all)]),
  ];
}

/** Each flow's sequence and page map, as Mermaid blocks (GitHub draws them in PRs and comments). */
function diagrams(flows: ProvenFlow[]): string[] {
  const drawn = flows
    .map((flow) => ({ flow, text: mermaidOf(flow) }))
    .filter((each) => each.text !== "");
  if (drawn.length === 0) return [];
  return ["## Diagrams", "", ...drawn.flatMap(({ flow, text }) => [`### ${flow.title}`, "", text, ""])];
}

/** The text an agent replies from: never from its memory of the run. The result comes first, and what failed before what held. */
export function summaryOf(run: ProofRun): string {
  const flows: ProvenFlow[] = counted(run.flows);
  const bad: ProvenFlow[] = flows.filter((flow) => verdicts[flow.verdict]?.fails ?? true);
  const others: number = run.otherFailures ?? 0;
  const { now, kept } = headlinesOf(run);
  const { size, bad: secrets, facts, warnings } = contentsOf(run);
  return [
    `# ${now}${kept === undefined ? "" : ` · from earlier runs: ${kept}`}`,
    "",
    ...(run.title === undefined && run.link === undefined ? [] : [[...(run.title === undefined ? [] : [`**${run.title.replace(/[\\`*_<>[\]]/g, "\\$&")}**`]), ...(run.link === undefined ? [] : [run.link])].join(" · "), ""]),
    ...(secrets.length > 0 ? [`**Not safe to send:** ${secrets.join(" ")}`, ""] : []),
    `Against ${run.against}${run.baseUrl ? ` (${run.baseUrl})` : ""}, ${versionText(run)}, ${run.startedAt}.`,
    ...(others > 0 ? ["", `${others} other ${others === 1 ? "test" : "tests"} that ${others === 1 ? "doesn't" : "don't"} use proof failed in the same run.`] : []),
    "",
    `What the player carries: ${size}.`,
    ...[...facts, ...warnings].map((each) => `- ${each}`),
    "",
    notesEnd,
    "",
    ...(bad.length > 0
      ? ["## Not proved", "", ...bad.flatMap((flow) => [lineOf(flow), ...(flow.errorFull && flow.errorFull !== flow.error ? ["", ...fenced(flow.errorFull), ""] : [])]), ""]
      : []),
    "## Every proof",
    "",
    ...shownOf(flows).flatMap((each) => linesOf(each, run.flows)),
    "",
    ...diagrams(flows),
  ].join("\n");
}

function fenced(text: string): string[] {
  const fence: string = text.includes("```") ? "~~~~" : "```";
  return [`  ${fence}`, ...text.split("\n").map((line) => `  ${line}`), `  ${fence}`];
}
