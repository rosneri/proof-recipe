import { mermaidOf } from "./diagram.js";
import { shownOf, titleOf, type Shown } from "./scenarios.js";
import type { ProofRun, ProvenFlow } from "./types.js";

function laterOf(flow: ProvenFlow): string {
  const at = flow.recorded;
  return at ? ` Recorded later: ${at.against}, commit ${at.commit}, ${at.startedAt}.` : "";
}

function lineOf(flow: ProvenFlow, title: string = flow.title): string {
  const steps: number = flow.events.filter((event) => event.kind === "step").length;
  const fromTest: number = flow.trail.filter((row) => row.source === "test").length;
  const serverRows: number = flow.trail.length - fromTest;
  const server: string =
    (flow.trailRead ? `${serverRows} server actions` : "server not read") +
    (fromTest > 0 ? `, ${fromTest} noted by the test` : "") +
    (flow.untagged?.length ? `, matched by time for ${flow.untagged.join("; ")}` : "");
  if (flow.verdict === "proved") {
    return `- **${title}** (${flow.project}): proved, ${steps} steps, ${server}.${laterOf(flow)}`;
  }
  const where: string = flow.failedAt === undefined ? "" : ` at ${flow.failedAt.toFixed(1)} s`;
  return `- **${title}** (${flow.project}): failed${where}: ${flow.error ?? "no error given"}.${laterOf(flow)}`;
}

/** The readable title, and the description when the test gave one: "Pay With PayPal: The member pays…". */
function variationTitle(flow: ProvenFlow): string {
  const scenario = flow.scenario;
  const title: string = scenario ? scenario.title ?? titleOf(scenario.name) : flow.title;
  return scenario?.description ? `${title}: ${scenario.description}` : title;
}

function linesOf(shown: Shown): string[] {
  if ("flow" in shown) return [lineOf(shown.flow)];
  const proved: number = shown.flows.filter((flow) => flow.verdict === "proved").length;
  const first: ProvenFlow | undefined = shown.flows[0];
  const forksAt: number | undefined = first?.scenario?.forksAt;
  const fork: string = forksAt === undefined ? "" : `, forking at step ${forksAt + 1}`;
  return [
    `- **${shown.group}** (${first?.project ?? "unknown"}): ${proved} of ${shown.flows.length} variations proved${fork}.`,
    ...shown.flows.map((flow) => `  ${lineOf(flow, variationTitle(flow))}`),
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

/** The text an agent replies from: never from its memory of the run. */
export function summaryOf(run: ProofRun): string {
  const proved: number = run.flows.filter((flow) => flow.verdict === "proved").length;
  return [
    `# Proof run, ${run.startedAt}`,
    "",
    `Proved ${proved} of ${run.flows.length} flows against ${run.against} (${run.baseUrl}), commit ${run.commit}.`,
    "",
    ...shownOf(run.flows).flatMap(linesOf),
    "",
    ...diagrams(run.flows),
  ].join("\n");
}
