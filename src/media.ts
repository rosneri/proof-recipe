import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { ProvenFlow } from "./types.js";

export interface InlinedVideo {
  file: string;
  base64: string;
}

/** Reads each recording into base64 and removes the file, so index.html alone carries the run. */
export function inlined(folder: string, flows: ProvenFlow[]): InlinedVideo[] {
  const files: string[] = flows.flatMap((flow) => [
    ...(flow.video === undefined ? [] : [flow.video]),
    ...flow.extraVideos,
  ]);
  return files.map((file) => {
    const path: string = join(folder, file);
    const base64: string = readFileSync(path).toString("base64");
    rmSync(path);
    return { file, base64 };
  });
}

/** Reads the screenshots the page maps show into data: URIs, keyed by their path. Leaves the files. */
export function inlinedShots(folder: string, shots: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const shot of new Set(shots)) {
    try {
      out[shot] = `data:image/png;base64,${readFileSync(join(folder, shot)).toString("base64")}`;
    } catch {
      continue;
    }
  }
  return out;
}

export interface InlinedPage {
  file: string;
  html: string;
}

/** Reads each HTML capture into the player and leaves the files beside it for opening on their own. */
export function inlinedPages(folder: string, flows: ProvenFlow[]): InlinedPage[] {
  const files: string[] = [
    ...new Set(flows.flatMap((flow) => flow.events.flatMap((event) => (event.html ? [event.html] : [])))),
  ];
  return files.flatMap((file) => {
    try {
      return [{ file, html: readFileSync(join(folder, file), "utf8") }];
    } catch {
      return [];
    }
  });
}
