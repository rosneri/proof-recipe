import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { playerOf } from "./player.js";

/** The parts of a run that say what it proved, without when, how long, or which ids. */
export function fingerprintOf(run: { flows: Array<Record<string, unknown>> }): unknown {
  return run.flows.map((flow) => {
    const events = (flow.events as Array<Record<string, unknown>>) ?? [];
    const trail = (flow.trail as Array<Record<string, unknown>>) ?? [];
    return {
      flow: flow.flow,
      title: flow.title,
      project: flow.project,
      verdict: flow.verdict,
      error: flow.error,
      notCovered: flow.notCovered,
      problems: ((flow.problems as Array<Record<string, unknown>>) ?? []).map((each) => ({ kind: each.kind, text: each.text })),
      shown: flow.shown,
      actors: flow.actors,
      trailRead: flow.trailRead,
      ...(flow.recorded !== undefined && { recordedLater: true }),
      scenario: flow.scenario,
      events: events.map((e) => ({ kind: e.kind, text: e.text, actor: e.actor })),
      trail: trail.map((t) => ({ name: t.name, outcome: t.outcome, actor: t.actor, effect: t.effect, step: t.step })),
    };
  });
}

/** A hash of the player around the proofs, so a changed player is shown too. */
export function playerHash(): string {
  return createHash("sha256").update(playerOf({ against: "", baseUrl: "", commit: "", startedAt: "", flows: [] })).digest("hex");
}

function filesUnder(path: string): string[] {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).sort().flatMap((name) => filesUnder(`${path}/${name}`));
}

/** A hash of everything that decides what the self-test's example shows. */
export function inputsHash(root: string, inputs: string[]): string {
  const hash = createHash("sha256");
  for (const input of inputs) {
    for (const file of filesUnder(`${root}${input}`)) {
      hash.update(`${file.slice(root.length)}\n`);
      hash.update(readFileSync(file, "utf8").replace(/\r\n/g, "\n"));
    }
  }
  return hash.digest("hex");
}

/** What the example's hash covers: the self-test flows, the recorder and player, and their checks. */
export const exampleInputs: string[] = ["flows/selftest", "src", "proof.config.ts", "scripts/check-player.ts"];
