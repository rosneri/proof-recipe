/** One encoded video frame, as WebCodecs hands it out. */
export interface EncodedFrame {
    /** Milliseconds from the start of the video. */
    at: number;
    key: boolean;
    data: Uint8Array;
}
export interface WebmTrack {
    /** The Matroska codec id, e.g. "V_VP9" or "V_VP8". */
    codec: string;
    width: number;
    height: number;
    /** Frames per second, written as the track's default frame duration. */
    fps: number;
}
/**
 * Writes one video track as a WebM file with a seek head and cues, so players can seek in it.
 * The first frame must be a key frame.
 */
export declare function webmOf(track: WebmTrack, frames: EncodedFrame[]): Uint8Array;
