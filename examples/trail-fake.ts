import type { ReadTrail } from "proof-recipe";

/** Says that these rows are made up, so the player labels them. */
export const standIn = true;

/** A stand-in trail source to see the lane in the player before you build the real one. */
export const readTrail: ReadTrail = async (ask) =>
  ask.traceIds.map((traceId, step) => ({
    at: new Date(Date.parse(ask.from) + 6_000 + step * 1_000).toISOString(),
    traceId,
    requestId: `request-${step}`,
    name: `action_of_step_${step + 1}`,
    outcome: "done",
    actor: "example-user",
    effect: step === 0 ? "read" : "write",
    milliseconds: 20 + step * 7,
  }));
