import type { EncodedFrame } from "./webm.js";
/** Writes one H.264 track as an MP4 file that plays while it loads: what a player needs first comes first. */
export interface Mp4Track {
    width: number;
    height: number;
    /** The encoder's own description of its stream (an AVCDecoderConfigurationRecord). */
    description: Uint8Array;
    /** Milliseconds the last frame stays. */
    lastFor: number;
    /** Whether the colours use all 256 levels, as those of a screen do. */
    fullRange?: boolean;
}
export declare function mp4Of(track: Mp4Track, frames: EncodedFrame[]): Uint8Array;
