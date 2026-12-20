export type ProofEventKind = "step" | "hint" | "check" | "fail" | "snapshot";

/** One thing the test said, stamped in seconds from the start of the shown video. */
export interface ProofEvent {
  at: number;
  kind: ProofEventKind;
  text: string;
  /** The runner's clock when the test said it, ISO 8601: the moment of its screenshot. */
  takenAt?: string;
  /** The shown page's screenshot at that moment, relative to the run folder (shots/…). */
  shot?: string;
  /** The shown page captured as one HTML file at that moment, relative to the run folder (snaps/…). */
  html?: string;
}

/** The trace id every request to the app carried during one step. */
export interface StepTrace {
  step: number;
  traceId: string;
}

/** What the proof fixture writes about one test (attached as proof.json, read by the reporter). */
export interface ProofRecord {
  shown: string;
  events: ProofEvent[];
  zeroAt?: number;
  endedAt?: number;
  actors: string[];
  traces: StepTrace[];
  /** Rows the test added with proof.track / proof.note, already under their step. */
  lane?: TrailRow[];
}

/** One thing the server did, as your trail source answers it. Only `at` and `name` are required. */
export interface ServerRow {
  at: string;
  name: string;
  traceId?: string;
  requestId?: string;
  outcome?: string;
  actor?: string;
  effect?: string;
  milliseconds?: number;
  detail?: Record<string, string>;
  /** "test" for rows the test added itself with proof.track or proof.note; absent for the server's. */
  source?: "server" | "test";
}

/** A server row placed under the step it belongs to. */
export interface TrailRow extends ServerRow {
  step: number;
}

export type Verdict = "proved" | "failed";

export interface ProvenFlow {
  flow: string;
  title: string;
  project: string;
  verdict: Verdict;
  failedAt?: number;
  error?: string;
  video?: string;
  extraVideos: string[];
  events: ProofEvent[];
  trail: TrailRow[];
  trailRead: boolean;
}

/** A whole run: what the player, summary.md and run.json are written from. */
export interface ProofRun {
  against: string;
  baseUrl: string;
  commit: string;
  startedAt: string;
  flows: ProvenFlow[];
}

export interface TrailAsk {
  baseUrl: string;
  traceIds: string[];
  from: string;
  until: string;
}

/** Implement this in a module and pass its path as PROOF_TRAIL to fill the server lane. */
export type ReadTrail = (ask: TrailAsk) => Promise<ServerRow[]>;
