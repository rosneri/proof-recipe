import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { beforeOf } from "./changes.js";
import { filmsOf, picturesOf, type InlinedPage, type InlinedVideo } from "./media.js";
import { Mistake } from "./mistake.js";
import { named, noneNamed } from "./named.js";
import { dataOf, type InlinedPicture } from "./pictures.js";
import { pageOf, type PlayerData } from "./player.js";
import { counted } from "./result.js";
import type { ProofRun, ProvenFlow } from "./types.js";
import { playerPage, readFrom } from "./update.js";

/**
 * A player as one page that needs nothing beside it: for an artifact, or any place that takes a single
 * HTML file and nothing else. The recordings are inside it as base64.
 */

/** The most bytes a page may be to be published as a claude.ai artifact. */
export const mostInArtifact: number = 16 * 1024 * 1024;

export interface Artifact {
  html: string;
  /** What it was made of. */
  player: PlayerData;
  /** Pictures and saved pages that are neither in the player nor beside it. The page does without them. */
  missing: string[];
}

function megabytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** The proofs asked for, each with its recording of the version before when the player has one. */
function chosen(flows: ProvenFlow[], only: string): ProvenFlow[] {
  const latest: ProvenFlow[] = counted(flows);
  const meant: ProvenFlow[] = named(latest, only);
  if (meant.length === 0) throw new Mistake(noneNamed(latest, only));
  const before = new Set(meant.map((flow) => beforeOf(flows, flow)));
  return flows.filter((flow) => meant.includes(flow) || before.has(flow));
}

/** Makes the page from the player at `path` (its folder, or its page). `only` takes the proofs of that name. */
export function artifactOf(path: string, { only, run, most = mostInArtifact }: { only?: string; run?: ProofRun; most?: number } = {}): Artifact {
  const page: string = playerPage(path);
  const folder: string = dirname(page);
  // A player that came alone may have been saved anywhere: what lies around it is not its own.
  const hasFolder: boolean = basename(page) === "index.html";
  const inside: PlayerData = readFrom(page);
  // A run that was looked over for secrets says more than the one in the file.
  const told: ProofRun = run ?? inside.run;
  const flows: ProvenFlow[] = only === undefined ? told.flows : chosen(told.flows, only);
  const beside = (file: string): Buffer | undefined => (hasFolder && existsSync(join(folder, file)) ? readFileSync(join(folder, file)) : undefined);
  const missing: string[] = [];

  const media: InlinedVideo[] = filmsOf(flows).map((file) => {
    const base64: string | undefined = inside.media.find((each) => each.file === file)?.base64 ?? beside(file)?.toString("base64");
    if (base64 === undefined) throw new Mistake(`The recording ${file} is neither in the player nor beside it. Give the run's whole folder.`);
    return { file, base64 };
  });
  const pictures: InlinedPicture[] = picturesOf(flows).flatMap((file) => {
    const known: InlinedPicture | undefined = inside.pictures.find((each) => each.file === file);
    if (known) return [known];
    const found: Buffer | undefined = beside(file);
    if (!found) missing.push(file);
    return found ? [{ file, data: `${dataOf(file)}${found.toString("base64")}` }] : [];
  });
  const saved = new Set(flows.flatMap((flow) => flow.events.flatMap((event) => (event.html === undefined ? [] : [event.html]))));
  const pages: InlinedPage[] = [...saved].flatMap((file) => {
    const html: string | undefined = inside.pages.find((each) => each.file === file)?.html ?? beside(file)?.toString("utf8");
    if (html === undefined) missing.push(file);
    return html === undefined ? [] : [{ file, html }];
  });

  const player: PlayerData = { run: { ...told, flows }, media, pictures, pages, ...(inside.theme !== undefined && { theme: inside.theme }) };
  // The page says how large it is.
  player.run.bytes = Buffer.byteLength(pageOf(player));
  const html: string = pageOf(player);
  const size: number = Buffer.byteLength(html);
  if (size > most) {
    const names: string = counted(flows).map((flow) => `"${flow.title}"`).join(", ");
    throw new Mistake(`As one page this is ${megabytes(size)}, and an artifact takes ${megabytes(most)}. Take fewer proofs with --flow. The proofs are: ${names}.`);
  }
  return { html, player, missing };
}
