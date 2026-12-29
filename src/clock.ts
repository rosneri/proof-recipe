import { withoutRetries } from "./result.js";
import type { ProofEvent, ProvenFlow, Touch } from "./types.js";

/**
 * The clock a viewer watches by. The recording runs at real speed and stands still at each check
 * long enough to read it, and a moment at each click, to see where it lands. A step or a hint that
 * would be gone before it was read stands for as long as it lacks. That time counts: a moment has
 * one time wherever it is written.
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

const shortest = 0.8;
const longest = 3.5;
/** Letters read in a second. Whoever needs longer can pause, or slow the player down. */
const pace = 40;
/** How long an exported video stands on a check that held. It stands at no click or step: a viewer sees that as stutter. */
export const inVideo = 1.5;
/** For a click: long enough to see where the pointer goes. Less when there are many. */
const pointing = 0.5;
const pointingAtMany = 0.3;
const many = 20;
/**
 * A recording runs a little behind the page. A check holds the moment something shows, and that is on
 * film only after this. The proof waits as long after a check before it does anything on the page.
 */
export const behind = 0.1;
/** One frame. A click is pointed at on the frame before it, or its outcome could already show. */
const frame = 0.04;

function readingTime({ text, why }: ProofEvent): number {
  const letters: number = text.length + (why?.sentence.length ?? 0);
  return Math.round(Math.min(longest, Math.max(shortest, 0.4 + letters / pace)) * 10) / 10;
}

/** How long a step or a hint should be on screen, with whatever happens meanwhile. */
function wanted(event: ProofEvent): number {
  return event.kind === "step" ? Math.min(2, readingTime(event)) : event.kind === "hint" ? Math.min(4, readingTime(event)) : 0;
}

type Watched = Pick<ProvenFlow, "events" | "touches" | "cuts">;

/** With `check`, the clock of a video: it stands that long on a check that held, on a failure to read it, and nowhere else. */
export function clockOf({ events, touches = [], cuts = [] }: Watched, check?: number): Clock {
  const holds: Hold[] = [];
  const moments: number[] = [];
  let held = 0;
  /** Where the recording has come to. It never goes back. */
  let stands = 0;
  const hold = (at: number, long: number, what: { event: number } | { touch: number }): void => {
    stands = Math.max(stands, at);
    holds.push({ at: stands, seen: stands + held, for: long, ...what });
    held += long;
  };
  const pointed: number[] = touches.flatMap((touch, index) => (touch.at <= 0 || check !== undefined ? [] : [index]));
  const long: number = pointed.length > many ? pointingAtMany : pointing;
  const pointAt = (until: number): void => {
    while (pointed.length > 0 && touches[pointed[0]!]!.at <= until) {
      const touch: number = pointed.shift()!;
      const { at } = touches[touch]!;
      // Never before its page is on screen.
      const cut: number = Math.max(0, ...cuts.filter((each) => each.at <= at).map((each) => each.at));
      hold(Math.max(cut, at - frame), long, { touch });
    }
  };
  // A try that failed before its check held is on the way to the answer, not one.
  const counting = new Set(withoutRetries(events));
  events.forEach((event, index) => {
    pointAt(event.at);
    if ((event.kind !== "check" && event.kind !== "fail") || !counting.has(event)) {
      moments.push(Math.max(event.at, stands) + held);
      const until: number | undefined = events[index + 1]?.at;
      const between: number = until === undefined ? 0 : pointed.filter((touch) => touches[touch]!.at <= until).length * long;
      const lacking: number = until === undefined ? 0 : wanted(event) - (until - event.at) - between;
      if (lacking > 0.1 && check === undefined) hold(event.at, Math.round(lacking * 10) / 10, { event: index });
      return;
    }
    // The flow does nothing on the page before that. The app may bring another one up.
    const next: number[] = [...cuts, ...touches].map((each) => each.at).filter((at) => at > event.at);
    const at: number = Math.max(event.at, stands, Math.min(event.at + behind, Math.min(...next) - frame));
    moments.push(at + held);
    hold(at, event.kind === "check" ? (event.pause ?? check ?? readingTime(event)) : check === undefined ? readingTime(event) : Math.max(check, readingTime(event)), { event: index });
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
