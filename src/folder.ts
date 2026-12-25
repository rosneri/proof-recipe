import { basename } from "node:path";
import type { ProofEvent, ProofRecord, ProvenFlow } from "./types.js";

function two(value: number): string {
  return String(value).padStart(2, "0");
}

export function runFolderName(startedAt: Date, against: string): string {
  const day = `${startedAt.getFullYear()}${two(startedAt.getMonth() + 1)}${two(startedAt.getDate())}`;
  return `${day}-${two(startedAt.getHours())}${two(startedAt.getMinutes())}-${against}`;
}

export function flowName(specFile: string): string {
  return basename(specFile).replace(/\.proof\.ts$/, "");
}

export interface Ending {
  flow: string;
  title: string;
  description?: string;
  project: string;
  passed: boolean;
  error: string | undefined;
  record: ProofRecord;
  video: string | undefined;
  extraVideos: string[];
}

function failedAt(events: ProofEvent[]): number | undefined {
  return events.find((event) => event.kind === "fail")?.at ?? events.at(-1)?.at;
}

export function provenFlow(ending: Ending): ProvenFlow {
  const flow: ProvenFlow = {
    flow: ending.flow,
    title: ending.title,
    ...(ending.description !== undefined && { description: ending.description }),
    ...(ending.record.loadSeconds !== undefined && { loadSeconds: ending.record.loadSeconds }),
    project: ending.project,
    verdict: ending.passed ? "proved" : "failed",
    ...(ending.video !== undefined && { video: ending.video }),
    extraVideos: ending.extraVideos,
    events: ending.record.events,
    trail: [...(ending.record.lane ?? [])],
    trailRead: false,
    actors: ending.record.actors,
    shown: ending.record.shown,
    visits: ending.record.visits ?? [],
    ...(ending.record.untagged && { untagged: ending.record.untagged }),
    ...(ending.record.scenario && { scenario: ending.record.scenario }),
  };
  if (ending.passed) return flow;

  const at: number | undefined = failedAt(ending.record.events);
  return {
    ...flow,
    ...(at !== undefined && { failedAt: at }),
    error: ending.error ?? "the test failed without a message",
  };
}
