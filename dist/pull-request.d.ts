import type { ProofRun, ProvenFlow } from "./types.js";
/** What a proof says on a pull request: the result, a clip, the checks, and what isn't covered. */
/** A proof on a pull request, and the file of its clip or picture in the same folder. */
export interface OnPullRequest {
    flow: ProvenFlow;
    clip?: string;
}
export interface CommentOptions {
    /** Where the whole player is, as an address or in words. */
    player: string;
    /** Why it is sent though it is marked "not safe to send". */
    unsafeBecause?: string;
}
/** Someone's words as they are: no formatting, and nobody and nothing on GitHub is called by them. */
export declare function plain(text: string): string;
/** The proofs to say something about: what went wrong first, then what came out another way than before. */
export declare function inOrder(flows: ProvenFlow[], all?: ProvenFlow[]): ProvenFlow[];
/** What of the run a reader of these proofs alone would take for good, in sentences. */
export declare function untold(run: ProofRun, flows: ProvenFlow[]): string[];
/** The comment, in Markdown. */
export declare function commentOf(run: ProofRun, proofs: OnPullRequest[], { player, unsafeBecause }: CommentOptions): string;
/** The comment for a place that took no clips. */
export declare function withoutClips(comment: string, clips: string[]): string;
