export type ProofEventKind = "step" | "hint" | "check" | "fail" | "snapshot";

/** How much a check matters: shown on its mark, and the player can filter and slow down by it. */
export type Severity = "critical" | "major" | "minor";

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
  /** What was on the page and could not be kept in `html`, in words. */
  missing?: string[];
  /** On a check or fail: how much it matters, when the test said (none counts as "major"). */
  severity?: Severity;
  /** On a step: the actor who acted in it (named by the test, else the first to navigate or send). */
  actor?: string;
}

/** A page an actor landed on: a load, a redirect's end, or an in-app route change. */
export interface PageVisit {
  /** Seconds from the start of the shown video. */
  at: number;
  /** The runner's clock, ISO 8601. */
  takenAt: string;
  actor: string;
  url: string;
  /** The step it happened in (0 before the first step, like the lane). */
  step: number;
  /** The addresses the browser was redirected through to get here, first to last. */
  redirects?: string[];
}

/** The trace id every request to the app carried during one step. */
export interface StepTrace {
  step: number;
  traceId: string;
}

/**
 * Which variation of a claim a test is: written by `variations()` (or `test.use({ scenario })`).
 * Tests that share a `group` in one file and project are shown and summarised together.
 */
export interface Scenario {
  /** The claim the variations share, e.g. "a member pays for the Pro plan". */
  group: string;
  /** What the whole claim is about, in plain sentences. Shown on every variation's overview card. */
  groupDescription?: string;
  /** This variation's key in the table, e.g. "paypal". Shown as a Title Case heading unless `title` is given. */
  name: string;
  /** An explicit heading for this variation, e.g. "Pay With PayPal". Defaults to `name` in Title Case. */
  title?: string;
  /** What this variation does and expects, in plain language: setup, action, expected outcome. */
  description?: string;
  /** What this variation sets, as text to show (method: paypal). */
  params?: Record<string, string>;
}

/** A scenario as the run shows it: with the step where its group's variations stop sharing steps. */
export interface PlacedScenario extends Scenario {
  /** Index of the first step (counted from 0) whose text is not the same in every variation. */
  forksAt?: number;
}

/** What the proof fixture writes about one test (attached as proof.json, read by the reporter). */
export interface ProofRecord {
  shown: string;
  scenario?: Scenario;
  events: ProofEvent[];
  zeroAt?: number;
  /** When the shown page opened, and how long it then took to be on screen (left out of the video). */
  openedAt?: number;
  loadSeconds?: number;
  endedAt?: number;
  actors: string[];
  traces: StepTrace[];
  /** Rows the test added with proof.track / proof.note, already under their step. */
  lane?: TrailRow[];
  /** Every page each actor landed on, in order. */
  visits?: PageVisit[];
  /** Addresses whose requests could not be tagged for the server lane, and why. */
  untagged?: string[];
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
  /** The test's `description` annotation: what the proof shows, for its opening card. */
  description?: string;
  loadSeconds?: number;
  project: string;
  verdict: Verdict;
  failedAt?: number;
  error?: string;
  video?: string;
  extraVideos: string[];
  events: ProofEvent[];
  trail: TrailRow[];
  trailRead: boolean;
  /** The actors the test opened, in order, and the one whose video is the proof's. */
  actors?: string[];
  shown?: string;
  visits?: PageVisit[];
  /** Addresses whose requests could not be tagged for the server lane, and why. */
  untagged?: string[];
  /** Set when the flow is one variation of a claim. */
  scenario?: PlacedScenario;
  /** Set on a proof recorded into a player after it was built: where and when this one ran. */
  recorded?: RunStamp;
}

/** Where and when something ran. */
export type RunStamp = Pick<ProofRun, "against" | "baseUrl" | "commit" | "startedAt">;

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
