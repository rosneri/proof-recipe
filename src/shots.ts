import type { ProofEvent } from "./types.js";

export const shotsFolder = "shots";

/** The attachment name of the n-th event's screenshot, counted from 0. */
export function shotName(index: number): string {
  return `proof-shot-${String(index + 1).padStart(3, "0")}.png`;
}

export interface ShotCopy {
  from: string;
  to: string;
}

/** Points each event at its screenshot in the run folder, and lists the files to copy there. */
export function placedShots(
  events: ProofEvent[],
  attached: ReadonlyMap<string, string>,
  prefix: string,
): { events: ProofEvent[]; copies: ShotCopy[] } {
  const copies: ShotCopy[] = [];
  const placed: ProofEvent[] = events.map(({ shot, ...rest }) => {
    const from: string | undefined = shot === undefined ? undefined : attached.get(shot);
    if (shot === undefined || from === undefined) return rest;
    const to = `${shotsFolder}/${prefix}-${shot.replace(/^proof-shot-/, "")}`;
    copies.push({ from, to });
    return { ...rest, shot: to };
  });
  return { events: placed, copies };
}
