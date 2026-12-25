/** Cuts a piece out of a PNG that Chromium wrote (8 bits a channel, not interlaced). */
export interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
}
export declare function pngSize(png: Buffer): {
    width: number;
    height: number;
};
export declare function cropped(png: Buffer, box: Box): Buffer;
