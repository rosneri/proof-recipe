import type { TestResult } from "@playwright/test/reporter";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { partsOf, recordName } from "./parts.js";
import { sealedName, unseal, type Known } from "./sealed.js";
import { snapsFolder, shotsFolder } from "./shots.js";
import type { Clip, ProofEvent, ProofRecord, Touch } from "./types.js";

/** Brings the files of one try of a proof into the run folder. */

export interface Gathered {
  record: ProofRecord;
  video?: string;
  extraVideos: string[];
  /** The values that must not be in the player, when the test could tell them. */
  known?: Known[];
}

/** `text` as part of a file name, on any system. */
export function safeName(text: string): string {
  const plain: string = text.normalize("NFC").replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^[-.]+|[-.]+$/g, "");
  return plain.slice(0, 60) || "proof";
}

interface Source {
  record: ProofRecord;
  /** Where the file kept under `name` is. */
  find(name: string): string | undefined;
  /** Recordings that a fixture of your own attached, by name. */
  others: Map<string, string>;
}

/** What a test recorded: from the run's own folder, also when its worker died, else as attached. */
function sourceOf(parts: string, testId: string, result: TestResult): Source | undefined {
  const attached = new Map<string, string>();
  for (const each of result.attachments) if (each.path !== undefined) attached.set(each.name, each.path);
  const others = new Map([...attached].filter(([name]) => name.endsWith(".webm")));
  const folder: string = partsOf(parts, testId, result.retry);
  const written: string = join(folder, recordName);
  if (existsSync(written)) {
    const record = JSON.parse(readFileSync(written, "utf8")) as ProofRecord;
    return { record, find: (name) => [join(folder, name)].find((path) => existsSync(path)) ?? attached.get(name), others };
  }
  const body: Buffer | undefined = result.attachments.find((each) => each.name === recordName)?.body;
  if (body === undefined) return undefined;
  return { record: JSON.parse(body.toString("utf8")) as ProofRecord, find: (name) => attached.get(name), others };
}

export function gathered(run: string, parts: string, testId: string, result: TestResult, prefix: string, key?: string): Gathered | undefined {
  const source: Source | undefined = sourceOf(parts, testId, result);
  if (!source) return undefined;
  const { record, find, others } = source;

  function bring(from: string, to: string): void {
    mkdirSync(dirname(join(run, to)), { recursive: true });
    // The tool's own files move. An attachment also belongs to Playwright's report, so it is copied.
    if (from.startsWith(parts)) renameSync(from, join(run, to));
    else copyFileSync(from, join(run, to));
  }
  const placed = new Map<string, string | undefined>();
  /** Brings a file once, and gives its new name; undefined when there is no such file. */
  function place(name: string | undefined, folder: string, lead: RegExp): string | undefined {
    if (name === undefined) return undefined;
    if (!placed.has(name)) {
      const from: string | undefined = find(name);
      const to = `${folder}/${prefix}-${name.replace(lead, "")}`;
      if (from) bring(from, to);
      placed.set(name, from && to);
    }
    return placed.get(name);
  }

  const events: ProofEvent[] = record.events.map(({ shot, html, also, ...rest }) => {
    const shotTo: string | undefined = place(shot, shotsFolder, /^proof-shot-/);
    const htmlTo: string | undefined = place(html, snapsFolder, /^proof-html-/);
    const alsoTo = also?.map(({ page, shot: other }) => {
      const to: string | undefined = place(other, shotsFolder, /^proof-shot-/);
      return { page, ...(to !== undefined && { shot: to }) };
    });
    return { ...rest, ...(alsoTo && { also: alsoTo }), ...(shotTo !== undefined && { shot: shotTo }), ...(htmlTo !== undefined && { html: htmlTo }) };
  });

  const touches: Touch[] | undefined = record.touches?.map(({ shot, ...touch }) => {
    const to: string | undefined = place(shot, shotsFolder, /^proof-shot-/);
    return { ...touch, ...(to !== undefined && { shot: to }) };
  });

  const clips: Clip[] | undefined = record.clips?.map(({ file, ...clip }, index) => {
    if (file === undefined) return clip;
    const from: string | undefined = find(file);
    if (from === undefined) return { ...clip, missing: "The recording was cut off with the test." };
    const to = `${prefix}-${index + 1}-${safeName(clip.label)}.webm`;
    bring(from, to);
    return { ...clip, file: to };
  });

  const films: string[] = (clips ?? []).flatMap((clip) => (clip.file === undefined ? [] : [clip.file]));
  if (!clips) {
    for (const [name, path] of others) {
      const to = `${prefix}-${safeName(name.replace(/\.webm$/, ""))}.webm`;
      bring(path, to);
      if (name === `${record.shown}.webm`) films.unshift(to);
      else films.push(to);
    }
  }
  const sealed: string = join(partsOf(parts, testId, result.retry), sealedName);
  const known: Known[] | undefined = key !== undefined && existsSync(sealed) ? unseal(readFileSync(sealed), key) : undefined;
  rmSync(partsOf(parts, testId, result.retry), { recursive: true, force: true });
  const opening: string | undefined = clips?.[record.cuts?.[0]?.page ?? 0]?.file;
  const video: string | undefined = opening ?? films[0];
  return {
    record: { ...record, events, ...(touches && { touches }), ...(clips && { clips }) },
    ...(known && { known }),
    ...(video !== undefined && { video }),
    extraVideos: films.filter((each) => each !== video),
  };
}
