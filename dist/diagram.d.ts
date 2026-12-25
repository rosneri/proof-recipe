import type { ProvenFlow } from "./types.js";
/**
 * Two diagrams of one proof, built only from what the run recorded:
 * - a sequence diagram: who acted in each step, what the app and the test did, what was checked;
 * - a page map: the pages each actor landed on, in order, with redirects and the step screenshots.
 * Each comes as data, as Mermaid (for summary.md, which GitHub renders) and as SVG (for the player).
 */
export type Tone = "plain" | "write" | "test" | "bad";
export interface SeqMessage {
    kind: "message";
    from: string;
    to: string;
    text: string;
    tone: Tone;
    /** Seconds into the video, to seek to. */
    at: number;
}
export interface SeqCheck {
    kind: "check";
    on: string;
    text: string;
    ok: boolean;
    at: number;
}
export type SeqItem = SeqMessage | SeqCheck;
export interface SeqBand {
    /** Counted from 0; -1 for what came before the first step. */
    number: number;
    title: string;
    at: number;
    /** When the player shows it: "0:42". */
    time: string;
    actor: string;
    items: SeqItem[];
}
export interface Sequence {
    /** Actors first, then "app" and "test" when anything reached them. */
    lifelines: string[];
    bands: SeqBand[];
}
export interface PageNode {
    id: string;
    route: string;
    url: string;
    at: number;
    step: number;
    /** The screenshot taken first while the shown actor was on this page. */
    shot?: string;
    checks: {
        text: string;
        ok: boolean;
        at: number;
    }[];
}
export interface PageEdge {
    from: string;
    to: string;
    label: string;
    step: number;
    at: number;
    redirects: string[];
}
export interface PageLane {
    actor: string;
    nodes: PageNode[];
    edges: PageEdge[];
}
export declare const appLine = "app";
export declare const testLine = "test";
/** A page's address as a route: the path, with ids folded so /orders/12 and /orders/13 match. */
export declare function routeOf(url: string, origin?: string): string;
export declare function sequenceOf(flow: ProvenFlow): Sequence;
/** Both diagrams of a flow, as Mermaid, for summary.md. Empty when there is nothing to draw. */
export declare function mermaidOf(flow: ProvenFlow): string;
export declare function pagesOf(flow: ProvenFlow): PageLane[];
export declare function sequenceMermaid(seq: Sequence): string;
export declare function pagesMermaid(lanes: PageLane[]): string;
export declare function sequenceSvg(seq: Sequence, name?: string): string;
/** `images` maps a screenshot's path (shots/…) to what an <image> can load: a data: URI or the path. */
export declare function pagesSvg(lanes: PageLane[], images?: Record<string, string>, name?: string): string;
