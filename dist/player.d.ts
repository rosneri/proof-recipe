import type { InlinedPage, InlinedVideo } from "./media.js";
import type { ProofRun } from "./types.js";
export declare function playerOf(run: ProofRun, videos?: InlinedVideo[], pages?: InlinedPage[], shots?: Record<string, string>): string;
