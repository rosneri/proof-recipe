import type { Browser } from "@playwright/test";
import type { ProofEvent, ProofRun, ProvenFlow } from "./types.js";
export interface ExportOptions {
    /** Size of the exported video in pixels. Default 1920×1080. */
    width?: number;
    height?: number;
    /** Frames per second. Default 25, the rate Playwright records at. */
    fps?: number;
    /** Show the side panel with the steps and the server's work. Default true; false keeps captions and the timeline. */
    panel?: boolean;
    /** Play at a quarter speed within half a second of each check, as the player does. Default true. */
    slow?: boolean;
    /** Target bitrate in bits per second. Default 6 Mb/s. */
    bitrate?: number;
    /** Pages filming at once, each encoding its own part. Default: one per core, up to four. */
    parallel?: number;
    /** Told about each frame as it is filmed, for progress. */
    progress?: (done: number, total: number) => void;
}
/**
 * The moment of the recording each exported frame shows, in seconds. Near checks the recording
 * advances at a quarter of the frame rate, so the check stays readable, as in the player.
 */
export declare function framesOf(events: ProofEvent[], length: number, fps: number, slow?: boolean): number[];
/**
 * Where the recording and the caption strip go in the stage. The strip is reserved along the
 * bottom and the recording is fitted into what is left above it, so a caption never covers the
 * recording. Plain JavaScript: the export page runs this source and the tests run the same text.
 */
export declare const layoutSource: string;
/** The export layout of one flow: the recording, a caption for the latest check, the side panel and the timeline. */
export declare function exportPageOf(flow: ProvenFlow, options?: {
    panel?: boolean;
    rows?: number;
}): string;
declare global {
    interface Window {
        ready: Promise<number>;
        show(time: number): Promise<void>;
        startEncoder(config: Record<string, unknown>): Promise<void>;
        encode(jpeg: string, index: number, fps: number, key: boolean): Promise<void>;
        take(): EncodedChunk[];
        finish(): Promise<EncodedChunk[]>;
    }
}
interface EncodedChunk {
    at: number;
    key: boolean;
    data: string;
}
/**
 * Films one flow's export layout in Chromium, one frame at a time, and encodes it as VP9 WebM.
 * `recording` is the flow's shown video (the .webm Playwright recorded).
 */
export declare function exportFlow(browser: Browser, flow: ProvenFlow, recording: Uint8Array, options?: ExportOptions): Promise<Uint8Array>;
/** Reads a recording from the run folder, or from index.html when the run inlined it. */
export declare function recordingOf(folder: string, file: string): Uint8Array | undefined;
export interface ExportRunOptions extends ExportOptions {
    /** Only flows whose name or title contains this text. */
    only?: string;
    /** Only the flows that failed. */
    failed?: boolean;
    /** Told when each flow starts and finishes. */
    log?: (line: string) => void;
}
/** The exported file of a flow, relative to the run folder: videos/<the recording's name>. */
export declare function exportNameOf(flow: ProvenFlow): string | undefined;
/** Exports every chosen flow of a run folder to videos/, and returns the files written, relative to it. */
export declare function exportRun(browser: Browser, folder: string, run: ProofRun, options?: ExportRunOptions): Promise<string[]>;
export {};
