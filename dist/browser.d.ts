import type { Browser, LaunchOptions } from "@playwright/test";
/** A browser of the tool's own, for work after the proofs. `like` is how the run's config starts one. */
export declare function openBrowser(like?: LaunchOptions): Promise<Browser>;
