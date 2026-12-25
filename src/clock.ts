import { withoutRetries } from "./result.js";
import type { ProofEvent, ProvenFlow, Touch } from "./types.js";

/**
 * The clock a viewer watches by. The recording runs at real speed and stands still at each check
 * long enough to read it, and a moment at each click, to see where it lands. That time counts: a
 * moment has one time wherever it is written.
 */

/** Where the recording stands still, for how long, and for what: something said, or a click. */
export interface Hold {
  /** The moment of the recording it stands on, and when a viewer sees it begin. */
  at: number;
  seen: number;
  for: number;
  /** Its place among the proof's events, or among its touches. */
  event?: number;
  touch?: number;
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
/** For a click: long enough to see where the pointer goes. Less when there are many. */
const pointing = 0.7;
const pointingAtMany = 0.4;
const many = 20;
/**
 * A recording runs a little behind the page. A check holds the moment something shows, and that is on
 * film only after this. The proof waits as long after a check before it goes on.
 */
export const behind = 0.1;
/** One frame. A click is pointed at on the frame before it, or its outcome could already show. */
const frame = 0.04;

function readingTime({ text, why }: ProofEvent): number {
  const letters: number = text.length + (why?.sentence.length ?? 0);
  return Math.round(Math.min(longest, Math.max(shortest, 0.8 + letters / pace)) * 10) / 10;
}

/** A double click, or a second one on the same spot, is pointed at once. */
function isAgain(one: Touch, before: Touch | undefined): boolean {
  return before !== undefined && before.page === one.page && before.kind === one.kind && one.at - before.at < 1 && Math.hypot(one.x - before.x, one.y - before.y) < 0.01;
}

type Watched = Pick<ProvenFlow, "events" | "touches" | "cuts">;

export function clockOf({ events, touches = [], cuts = [] }: Watched): Clock {
  const holds: Hold[] = [];
  const moments: number[] = [];
  let held = 0;
  const hold = (at: number, long: number, what: { event: number } | { touch: number }): void => {
    holds.push({ at, seen: at + held, for: long, ...what });
    held += long;
  };
  const pointed: number[] = touches.flatMap((touch, index) => (touch.at <= 0 || isAgain(touch, touches[index - 1]) ? [] : [index]));
  const long: number = pointed.length > many ? pointingAtMany : pointing;
  const pointAt = (until: number): void => {
    while (pointed.length > 0 && touches[pointed[0]!]!.at <= until) {
      const touch: number = pointed.shift()!;
      hold(Math.max(0, touches[touch]!.at - frame), long, { touch });
    }
  };
  // A try that failed before its check held is on the way to the answer, not one.
  const counting = new Set(withoutRetries(events));
  events.forEach((event, index) => {
    pointAt(event.at);
    if ((event.kind !== "check" && event.kind !== "fail") || !counting.has(event)) {
      moments.push(event.at + held);
      return;
    }
    const next: number[] = [...events.slice(index + 1), ...cuts, ...touches].map((each) => each.at).filter((at) => at > event.at);
    const at: number = Math.max(event.at, Math.min(event.at + behind, Math.min(...next) - frame));
    moments.push(at + held);
    hold(at, readingTime(event), { event: index });
  });
  pointAt(Number.POSITIVE_INFINITY);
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
export function failedAt(flow: Watched & Pick<ProvenFlow, "failedAt">): string | undefined {
  if (flow.failedAt === undefined) return undefined;
  const clock: Clock = clockOf(flow);
  const event: number = flow.events.findIndex((each) => each.kind === "fail" && each.at === flow.failedAt);
  return clockText(event === -1 ? seenAt(clock, flow.failedAt) : clock.moments[event]!);
}
