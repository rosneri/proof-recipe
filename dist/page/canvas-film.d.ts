/**
 * A recording drawn on a canvas, for a viewer that lets a page run scripts and refuses it any <video>, such as a
 * chat's preview of an HTML file (its content security policy has no media-src). The frames are taken out of the
 * WebM and decoded one by one, which no such rule covers. It behaves as much like a <video> as the reel asks of one.
 * Plain JavaScript, run by both pages.
 */
export declare const canvasFilmSource: string;
