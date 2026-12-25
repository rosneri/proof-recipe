import { withoutRetries } from "./result.js";
import type { ProofEvent, ProvenFlow } from "./types.js";

/**
 * The clock a viewer watches by. The recording runs at real speed and stands still at each check
 * long enough to read it, and that time counts: a moment has one time wherever it is written.
 */

/** Where the recording stands still, for how long, and for which event. */
export interface Hold {
  at: number;
  for: number;
  event: number;
}

export interface Clock {
  holds: Hold[];
  /** When each event comes, in the order of the proof's events. */
  moments: number[];
}

const shortest = 1.4;
const longest = 7;
/** Letters read in a second, slowly enough for someone new to the app. */
const pace = 20;

function readingTime({ text, why }: ProofEvent): number {
  const letters: number = text.length + (why?.sentence.length ?? 0);
  return Math.round(Math.min(longest, Math.max(shortest, 0.8 + letters / pace)) * 10) / 10;
}

export function clockOf({ events }: Pick<ProvenFlow, "events">): Clock {
  const holds: Hold[] = [];
  const moments: number[] = [];
  let held = 0;
  // A try that failed before its check held is on the way to the answer, not one.
  const counting = new Set(withoutRetries(events));
  events.forEach((event, index) => {
    moments.push(event.at + held);
    if ((event.kind !== "check" && event.kind !== "fail") || !counting.has(event)) return;
    const hold: Hold = { at: event.at, for: readingTime(event), event: index };
    holds.push(hold);
    held += hold.for;
  });
  return { holds, moments };
}

/** When a moment of the recording is seen. */
export function seenAt({ holds }: Clock, at: number): number {
  return holds.reduce((seen, hold) => (hold.at < at ? seen + hold.for : seen), at);
}

/** "0:42", "12:07". */
export function clockText(seconds: number): string {
  const whole: number = Math.max(0, Math.floor(seconds + 1e-6));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** The time of a proof's failure as the player shows it. */
export function failedAt(flow: Pick<ProvenFlow, "events" | "failedAt">): string | undefined {
  if (flow.failedAt === undefined) return undefined;
  const clock: Clock = clockOf(flow);
  const event: number = flow.events.findIndex((each) => each.kind === "fail" && each.at === flow.failedAt);
  return clockText(event === -1 ? seenAt(clock, flow.failedAt) : clock.moments[event]!);
}
