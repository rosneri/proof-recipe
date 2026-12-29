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
export declare const ids: {
    readonly ebml: 440786851;
    readonly ebmlVersion: 17030;
    readonly ebmlReadVersion: 17143;
    readonly ebmlMaxIdLength: 17138;
    readonly ebmlMaxSizeLength: 17139;
    readonly docType: 17026;
    readonly docTypeVersion: 17031;
    readonly docTypeReadVersion: 17029;
    readonly segment: 408125543;
    readonly seekHead: 290298740;
    readonly seek: 19899;
    readonly seekId: 21419;
    readonly seekPosition: 21420;
    readonly info: 357149030;
    readonly timecodeScale: 2807729;
    readonly muxingApp: 19840;
    readonly writingApp: 22337;
    readonly duration: 17545;
    readonly tracks: 374648427;
    readonly trackEntry: 174;
    readonly trackNumber: 215;
    readonly trackUid: 29637;
    readonly trackType: 131;
    readonly flagLacing: 156;
    readonly codecId: 134;
    readonly defaultDuration: 2352003;
    readonly video: 224;
    readonly pixelWidth: 176;
    readonly pixelHeight: 186;
    readonly cluster: 524531317;
    readonly timecode: 231;
    readonly simpleBlock: 163;
    readonly cues: 475249515;
    readonly cuePoint: 187;
    readonly cueTime: 179;
    readonly cueTrackPositions: 183;
    readonly cueTrack: 247;
    readonly cueClusterPosition: 241;
};
/**
 * Writes one video track as a WebM file with a seek head and cues, so players can seek in it.
 * The first frame must be a key frame.
 */
export declare function webmOf(track: WebmTrack, frames: EncodedFrame[]): Uint8Array;
/** Where a frame of a recording stands in its file. */
export interface FrameAt {
    /** Milliseconds from the start of the recording. */
    at: number;
    key: boolean;
    from: number;
    size: number;
}
/** The frames of a WebM file with one video track, also of one that was cut off; undefined when it is something else. */
export declare function framesIn(file: Uint8Array): {
    codec: string;
    frames: FrameAt[];
} | undefined;
