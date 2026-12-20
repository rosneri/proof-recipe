/** Every step, hint and check stays on screen at least this long, so a viewer can read it. */
export const minimumHold = Number(process.env.PROOF_MIN_HOLD ?? 500);
/** The last thing said stays this long before the recording ends. */
export const tailHold = 2_000;
export function waitBeforeNext(sinceLast, hold = minimumHold) {
    return Math.max(0, hold - sinceLast);
}
