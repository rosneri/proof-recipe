import type { ProofEvent } from "./types.js";

export const shotsFolder = "shots";
export const snapsFolder = "snaps";

/** The attachment name of the n-th event's screenshot, counted from 0. */
export function shotName(index: number): string {
  return `proof-shot-${String(index + 1).padStart(3, "0")}.png`;
}

/** The attachment name of the n-th event's HTML capture, counted from 0. */
export function htmlName(index: number): string {
  return `proof-html-${String(index + 1).padStart(3, "0")}.html`;
}

export interface ShotCopy {
  from: string;
  to: string;
}

/**
 * Points each event at its screenshot and HTML capture in the run folder, and lists the files
 * to copy there. An event whose file was not attached loses the reference.
 */
export function placedShots(
  events: ProofEvent[],
  attached: ReadonlyMap<string, string>,
  prefix: string,
): { events: ProofEvent[]; copies: ShotCopy[] } {
  const copies: ShotCopy[] = [];
  function place(name: string | undefined, folder: string, lead: RegExp): string | undefined {
    const from: string | undefined = name === undefined ? undefined : attached.get(name);
    if (name === undefined || from === undefined) return undefined;
    const to = `${folder}/${prefix}-${name.replace(lead, "")}`;
    copies.push({ from, to });
    return to;
  }
  const placed: ProofEvent[] = events.map(({ shot, html, ...rest }) => {
    const shotTo: string | undefined = place(shot, shotsFolder, /^proof-shot-/);
    const htmlTo: string | undefined = place(html, snapsFolder, /^proof-html-/);
    return { ...rest, ...(shotTo !== undefined && { shot: shotTo }), ...(htmlTo !== undefined && { html: htmlTo }) };
  });
  return { events: placed, copies };
}
