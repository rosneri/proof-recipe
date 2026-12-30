import type { Browser } from "@playwright/test";
import type { ProofRun, ProvenFlow } from "./types.js";
export interface ExportOptions {
    /** Size of the exported video in pixels. Default 1920×1080. */
    width?: number;
    height?: number;
    /** Frames per second. Default 25, the rate Playwright records at. */
    fps?: number;
    /** Draw the layout around the recording. Default true; false gives the recording alone, with no card and no stops. */
    layout?: boolean;
    /** Seconds the video stands on each check. Default 1.5. A check with a `pause` of its own keeps it. */
    pause?: number;
    /** Only the recording and the caption of each check: no card, side panel or timeline. Default false. */
    minimal?: boolean;
    /** Show the side panel with the steps and the server's work. Default true; false keeps captions and the timeline. */
    panel?: boolean;
    /** Stand still at each check long enough to read it, as the player does. Default true. */
    hold?: boolean;
    /** Only the seconds around each check and failure, for a place that takes small files. */
    cut?: boolean;
    /** Open on a card with the claim, the result and the version. Default true. */
    card?: boolean;
    /** CSS after the layout's own. `exportRun` takes the player's. */
    theme?: string;
    /** Where and which version it was, for that card. */
    where?: string;
    /** What the run is about, for that card. */
    subject?: string;
    /** @deprecated Say `hold`. */
    slow?: boolean;
    /** Target bitrate in bits per second. Default 8 Mb/s for a video of the default size, and as much less for a smaller one. */
    bitrate?: number;
    /** Pages filming at once, each encoding its own part. Default: two, on more than one core. */
    parallel?: number;
    /** Told about each frame as it is filmed, for progress. */
    progress?: (done: number, total: number) => void;
}
/** What an exported frame shows: a moment of the recording, and when a viewer sees it, or the opening card. */
export interface Shown {
    film: number;
    seen: number;
    card?: true;
}
/** Long enough to read what the card says. */
export declare function cardSeconds({ title, scenario, description }: Pick<ProvenFlow, "title" | "scenario" | "description">): number;
/**
 * The exported frames, by the player's clock: the recording at real speed, standing still at each
 * check and click. Without the holds each moment keeps the time it has with them.
 */
export declare function framesOf(flow: Pick<ProvenFlow, "events" | "touches" | "cuts">, length: number, fps: number, hold?: boolean, pause?: number): Shown[];
/** The frames around each check and failure, and the last ones. */
export declare function cutTo(flow: Pick<ProvenFlow, "events" | "touches" | "cuts">, frames: Shown[], pause?: number): Shown[];
/**
 * Where the recording and the caption strip go in the stage. The strip is reserved along the
 * bottom and the recording is fitted into what is left above it, so a caption never covers the
 * recording. Plain JavaScript: the export page runs this source and the tests run the same text.
 */
export declare const layoutSource: string;
/** The export layout of one flow: the recording, a caption for the latest check, the side panel and the timeline. */
export declare function exportPageOf(flow: ProvenFlow, options?: {
    theme?: string;
    panel?: boolean;
    minimal?: boolean;
    rows?: number;
    where?: string;
    subject?: string;
    cut?: boolean;
    pause?: number;
}): string;
declare global {
    interface Window {
        ready: Promise<number>;
        /** Puts the page itself at a moment, with the recording as a video in it. The checks look at it that way. */
        show(film: number, seen: number, card?: boolean): Promise<void>;
        make(part: {
            times: Shown[];
            first: number;
            width: number;
            height: number;
            fps: number;
            config: Record<string, unknown>;
            every: number;
            bare: boolean;
        }): Promise<{
            data: string;
            fullRange: boolean;
        } | null>;
        snap(clip?: Area): Promise<string>;
        give(chunks: EncodedChunk[], done: number): Promise<void>;
    }
}
interface Area {
    x: number;
    y: number;
    width: number;
    height: number;
    scale: number;
}
interface EncodedChunk {
    at: number;
    key: boolean;
    data: string;
}
/** A video, and what it is. */
export interface Exported {
    video: Uint8Array;
    kind: "mp4" | "webm";
    /** Seconds. */
    length: number;
    /** Why it is not an MP4. */
    why?: string;
}
/** One picture of a flow's story, as a PNG: at what went wrong, or else at the last thing that held. */
export declare function pictureOf(browser: Browser, flow: ProvenFlow, recordings: ReadonlyMap<string, Uint8Array>, options?: ExportOptions): Promise<Uint8Array>;
/**
 * Makes a video of one flow in Chromium, as an MP4, or as a WebM where the browser can't.
 * `recordings` holds the flow's .webm files by name, or is the one file of a flow with one page.
 */
export declare function exportFlow(browser: Browser, flow: ProvenFlow, recordings: ReadonlyMap<string, Uint8Array> | Uint8Array, options?: ExportOptions): Promise<Exported>;
/** Reads a recording or a picture from beside the player, or from the player when it holds it. `path` is the player's folder or its page. */
export declare function recordingOf(path: string, file: string): Uint8Array | undefined;
export interface ExportRunOptions extends ExportOptions {
    /** Only flows whose name or title contains this text. */
    only?: string;
    /** Only the flows that failed. */
    failed?: boolean;
    /** The most bytes a video may take. One that takes more is made again, smaller. */
    most?: number;
    /** Told about a video that takes more than `most` all the same. */
    tooLarge?: (file: string) => void;
    /** Told when each flow is done, or why it isn't. */
    log?: (line: string) => void;
}
/** GitHub takes a video of up to 10 MB from an account that doesn't pay. */
export declare const mostOnGitHub = 10000000;
/** The exported file of a flow, relative to the run folder: videos/<the recording's name>.mp4. */
export declare function exportNameOf(flow: ProvenFlow, { kind, cut }?: {
    kind?: Exported["kind"];
    cut?: boolean;
}): string | undefined;
/** The recordings of a flow and the pictures shown over them, by name. */
export declare function recordingsOf(path: string, flow: ProvenFlow): Map<string, Uint8Array>;
/** What the card says about where and when a flow was recorded. */
export declare function cardOf(run: ProofRun, flow: ProvenFlow): Pick<ExportOptions, "where" | "subject">;
/**
 * A video of at most so many bytes: as asked when that fits, or else smaller and with fewer bits.
 * It takes two or three goes, as how well a recording compresses shows only when it is made.
 */
export declare function exportWithin(browser: Browser, flow: ProvenFlow, recordings: ReadonlyMap<string, Uint8Array>, most: number, options?: ExportOptions): Promise<Exported>;
/**
 * Exports every chosen flow of a player to videos/, and returns the files written, relative to its
 * folder. `path` is the player's folder, or its page when that is all there is: then the videos go
 * to a folder named after it.
 */
export declare function exportRun(browser: Browser, path: string, run: ProofRun, options?: ExportRunOptions): Promise<string[]>;
export {};
