import { milliseconds } from "./settings.js";

/**
 * How long the flow itself waits after each thing it says. It needn't: whoever watches gets the time
 * to read from the player, which stands still for it (see `clockOf`).
 */
export function minimumHold(): number {
  return milliseconds("PROOF_MIN_HOLD", 0);
}

/** The recording goes on this long after the last thing said, so that is on it. */
export function tailHold(): number {
  return milliseconds("PROOF_TAIL_HOLD", 200);
}

/** Stops at one that is no length of time, before anything is recorded. */
export function checkHolds(): void {
  minimumHold();
  tailHold();
}

export function waitBeforeNext(sinceLast: number, hold: number = minimumHold()): number {
  return Math.max(0, hold - sinceLast);
}
