export const shotsFolder = "shots";
export const snapsFolder = "snaps";

/** The name of the n-th picture a proof took, counted from 0. */
export function shotName(index: number): string {
  return `proof-shot-${String(index + 1).padStart(3, "0")}.png`;
}

/** The name of the n-th event's HTML capture, counted from 0. */
export function htmlName(index: number): string {
  return `proof-html-${String(index + 1).padStart(3, "0")}.html`;
}
