/**
 * How long the flow itself waits after each thing it says. It needn't: whoever watches gets the time
 * to read from the player, which stands still for it (see `clockOf`).
 */
export const minimumHold: number = Number(process.env.PROOF_MIN_HOLD ?? 0);

/** The recording goes on this long after the last thing said, so that is on it. */
export const tailHold: number = Number(process.env.PROOF_TAIL_HOLD ?? 200);

export function waitBeforeNext(sinceLast: number, hold: number = minimumHold): number {
  return Math.max(0, hold - sinceLast);
}
