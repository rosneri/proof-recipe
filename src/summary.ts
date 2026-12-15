import type { ProofRun, ProvenFlow } from "./types";

function lineOf(flow: ProvenFlow): string {
  const steps: number = flow.events.filter((event) => event.kind === "step").length;
  const server: string = flow.trailRead ? `${flow.trail.length} server actions` : "server not read";
  if (flow.verdict === "proved") {
    return `- **${flow.title}** (${flow.project}): proved, ${steps} steps, ${server}.`;
  }
  const where: string = flow.failedAt === undefined ? "" : ` at ${flow.failedAt.toFixed(1)} s`;
  return `- **${flow.title}** (${flow.project}): failed${where}: ${flow.error ?? "no error given"}.`;
}

/** The text an agent replies from: never from its memory of the run. */
export function summaryOf(run: ProofRun): string {
  const proved: number = run.flows.filter((flow) => flow.verdict === "proved").length;
  return [
    `# Proof run, ${run.startedAt}`,
    "",
    `Proved ${proved} of ${run.flows.length} flows against ${run.against} (${run.baseUrl}), commit ${run.commit}.`,
    "",
    ...run.flows.map(lineOf),
    "",
  ].join("\n");
}
