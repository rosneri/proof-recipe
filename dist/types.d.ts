export type ProofEventKind = "step" | "hint" | "check" | "fail" | "snapshot";
/** How much a check matters: shown on its mark, and the player can filter and slow down by it. */
export type Severity = "critical" | "major" | "minor";
/** Why something failed, in words a reader who doesn't know the test can follow. */
export interface Why {
    /** One plain sentence: what was expected and what was seen. */
    sentence: string;
    expected?: string;
    seen?: string;
    /** The whole error, without the terminal's colour codes. */
    full: string;
}
/** Something the app itself did wrong while the proof ran. It fails nothing: a proof can be about it. */
export interface AppProblem {
    at: number;
    step: number;
    actor: string;
    kind: "page error" | "console error" | "failed request";
    text: string;
    /** How many times it happened, when more than once. */
    times?: number;
}
/** One thing the test said, stamped in seconds from the start of the shown video. */
export interface ProofEvent {
    at: number;
    kind: ProofEventKind;
    text: string;
    /** The runner's clock when the test said it, ISO 8601: the moment of its screenshot. */
    takenAt?: string;
    /** The shown page's screenshot at that moment, relative to the run folder (shots/…). */
    shot?: string;
    /** The recording does not show this moment, because the page had only just come: `shot` does. */
    still?: true;
    /** The shown page captured as one HTML file at that moment, relative to the run folder (snaps/…). */
    html?: string;
    /** On a check or fail: what was tested, in words. */
    tested?: string[];
    /** Whose page it is about, as an index into the proof's `clips`. */
    page?: number;
    /** A check on plain values: no page was looked at, so the one used last is shown. */
    valuesOnly?: true;
    /** The check looked at a page the flow opened by itself, so there is no recording of it. */
    notFilmed?: true;
    /** The other pages a check looked at, each with its own picture. */
    also?: {
        page: number;
        shot?: string;
    }[];
    /** Said before the recording began, so it isn't on it. */
    before?: true;
    /** On a fail: why. */
    why?: Why;
    /** On a fail: the flow broke here, outside any check. */
    outside?: true;
    /** On a fail: `expect.soft` said it, so the flow went on. */
    soft?: true;
    /** What was on the page and could not be kept in `html`, in words. */
    missing?: string[];
    /** On a check or fail: how much it matters, when the test said (none counts as "major"). */
    severity?: Severity;
    /** Seconds a viewer stands on this check, when the flow says so. */
    pause?: number;
    /** On a step: the actor who acted in it (named by the test, else the first to navigate or send). */
    actor?: string;
}
/** The recording of one page. A proof has one for every page and window its actors opened. */
export interface Clip {
    /** The recording, relative to the run folder. Left out when there is none. */
    file?: string;
    actor: string;
    /** Whose page it is, as shown: "grace", "ada, window 2". */
    label: string;
    /** Where the recording begins and ends on the proof's timeline, in seconds. */
    from: number;
    until?: number;
    /** Why there is no recording. */
    missing?: string;
}
/** From this moment on, the player shows this page: the one that is being used or checked. */
export interface Cut {
    at: number;
    page: number;
}
/** Where someone acted on a page: a click at a point, or a field typed in. Never what was typed. */
export interface Touch {
    /** Seconds from the start of the shown video. */
    at: number;
    /** Which of the clips it is on. */
    page: number;
    kind: "click" | "type";
    /** The point, or the field's corner and size, as parts of the recording's width and height (0 to 1). */
    x: number;
    y: number;
    width?: number;
    height?: number;
    /** The page at that moment, relative to the run folder (shots/…), when the recording may not have it. */
    shot?: string;
}
/** A page an actor landed on: a load, a redirect's end, or an in-app route change. */
export interface PageVisit {
    /** Seconds from the start of the shown video. */
    at: number;
    /** The runner's clock, ISO 8601. */
    takenAt: string;
    actor: string;
    url: string;
    /** The step it happened in, counted from 0; -1 before the first step. */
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
/** What a proof's files hold that matters when they are sent to someone. Names only, never values. */
export interface Carries {
    /** Who was signed in, by the name the flow gives them. */
    signedIn: string[];
    /** Those of them who started with a kept sign-in whose password is not among the values that were searched for. */
    keptSignIns?: string[];
    /** Others whose browser held a session, which may be a sign-in. */
    sessions?: string[];
    /** The masks that were set, and the ones that hid something. */
    masks: string[];
    matched: string[];
    /** What holds a value too short or too common to take out of texts. */
    notHidden?: string[];
    /** Parameters whose values are shown in addresses. */
    safeParams?: string[];
    /** Secrets that a page showed at a step or a check. The recording and the pictures have them. */
    onScreen?: Found[];
    /** Cookies that don't look like a sign-in, so nobody looked for them in the files. */
    notSearched?: string[];
}
/** A secret, or what looks like one, by its name and where it stands. Never the secret itself. */
export interface Found {
    name: string;
    where: string[];
    /** Whoever ran this proof says it is harmless. */
    harmless?: true;
}
/** What the proof fixture writes about one test (attached as proof.json, read by the reporter). */
export interface ProofRecord {
    shown: string;
    /** The app's address, when the test has another one than its project. */
    address?: string;
    /** Who started with a sign-in kept from before, how old it was, when the proof failed. */
    oldSignIns?: {
        actor: string;
        minutes: number;
    }[];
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
    /** What the flow says it does not show. */
    notCovered?: string[];
    problems?: AppProblem[];
    clips?: Clip[];
    cuts?: Cut[];
    touches?: Touch[];
    carries?: Carries;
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
    /** Nothing the app did: an answer the flow gave in its place. */
    standIn?: true;
}
/** A server row placed under the step it belongs to. */
export interface TrailRow extends ServerRow {
    /** Counted from 0; -1 before the first step. */
    step: number;
    /** How it was matched: by its trace, by a row of the same request, or only by its time, so it may be another proof's. */
    matched?: "trace" | "request" | "time";
}
/**
 * proved: every check held. failed: a check didn't, or the flow broke. unchecked: nothing was
 * tested. unrun: chosen but never started. stopped: cut off before the end. skipped: left out on
 * purpose. known: marked as expected to fail, and a check did.
 */
export type Verdict = "proved" | "failed" | "unchecked" | "unrun" | "stopped" | "skipped" | "known";
export interface ProvenFlow {
    /** Which test it is: its project, file, describe titles and title. */
    id?: string;
    flow: string;
    title: string;
    /** The test's `description` annotation: what the proof shows, for its opening card. */
    description?: string;
    loadSeconds?: number;
    project: string;
    verdict: Verdict;
    /** Which try this is, when the test was tried more than once (2 is the second). */
    tries?: number;
    /** An earlier try of a proof that was tried again: shown beside it, never counted. */
    triedAgain?: true;
    /** Together with `triedAgain`: the same proof on the version before, to compare with. */
    before?: true;
    failedAt?: number;
    /** Why it is not proved, in one plain sentence. */
    error?: string;
    /** The whole error behind it. */
    errorFull?: string;
    /** What the flow says it does not show. */
    notCovered?: string[];
    /** What the app itself did wrong meanwhile. */
    problems?: AppProblem[];
    /** The first recording; the others are in `extraVideos`. `clips` says whose each one is. */
    video?: string;
    extraVideos: string[];
    clips?: Clip[];
    cuts?: Cut[];
    touches?: Touch[];
    /** The runner's clock at second 0, in milliseconds. */
    zeroAt?: number;
    events: ProofEvent[];
    trail: TrailRow[];
    trailRead: boolean;
    /** Why the server lane could not be read. */
    trailFailed?: string;
    /** The rows come from a made-up trail source, to see what the lane looks like. */
    trailStandIn?: true;
    /** The actors the test opened, in order, and the one whose video is the proof's. */
    actors?: string[];
    shown?: string;
    visits?: PageVisit[];
    /** Addresses whose requests could not be tagged for the server lane, and why. */
    untagged?: string[];
    carries?: Carries;
    /** Secrets of its own run that are in its texts or saved pages. */
    found?: Found[];
    /** What is only shaped like a token. */
    lookLike?: Found[];
    /** Whether it was searched for its run's own secrets, or only for the shapes of tokens. */
    searched?: "known" | "shapes";
    /** Set when the flow is one variation of a claim. */
    scenario?: PlacedScenario;
    /** Where, when and against which version this one ran, when that isn't what the run says. */
    recorded?: RunStamp;
    /** The command that records it again, as it was asked for. */
    again?: string;
    /** Made before 1.0.0, when a check that was false could still look proved. */
    old?: true;
    /** Said beside a proof an update left in the player, or could not be sure about. */
    note?: string;
}
/** Where and when something ran. */
export type RunStamp = Pick<ProofRun, "against" | "baseUrl" | "commit" | "commitNote" | "startedAt">;
/** The version of the run's data. It goes up when something in it changes its meaning or goes away. */
export declare const runFormat = 1;
/** A whole run: what the player, summary.md and run.json are written from. docs/run-format.md describes it. */
export interface ProofRun {
    /** The version of this data, `runFormat`. Left out before 3.0.0. */
    format?: number;
    /** What the run is about, in the words of whoever ran it. */
    title?: string;
    /** The web address of the change, ticket or page it belongs to. */
    link?: string;
    against: string;
    baseUrl: string;
    /** The app's version: a commit, or "not known". */
    commit: string;
    /** How the version is known. */
    commitNote?: string;
    startedAt: string;
    /** Written while the run was still going: how many of its tests had ended. */
    unfinished?: {
        done: number;
        of: number;
    };
    flows: ProvenFlow[];
    /** Tests of the same run that don't use this tool and failed. */
    otherFailures?: number;
    /** The version of this tool that made it. Left out before 1.0.0. */
    madeWith?: string;
    /** How big the player is. */
    bytes?: number;
}
export interface TrailAsk {
    baseUrl: string;
    traceIds: string[];
    from: string;
    until: string;
}
/**
 * Implement this in a module and pass its path as PROOF_TRAIL to fill the server lane. A module
 * whose rows are made up also exports `standIn = true`, and the player says so.
 */
export type ReadTrail = (ask: TrailAsk) => Promise<ServerRow[]>;
