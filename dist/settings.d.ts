import type { Severity } from "./types.js";
/** Every word a setting takes, and what is said about one that it doesn't. */
export declare const severities: readonly Severity[];
/** Every variable the tool reads. The reference lists them from here. */
export declare const variables: Record<string, string>;
/** What to say about variables that look like one of the tool's, misspelt. They may be the flow's own, so nothing stops. */
export declare function misspelt(env?: Record<string, string | undefined>): string[];
/** A variable that is a length of time. */
export declare function milliseconds(name: string, unset: number): number;
/** A variable that is on or off. */
export declare function isOn(name: string, unset: boolean): boolean;
/** The settings a proof has besides Playwright's own. */
export declare const settings: readonly ["shown", "recordingSize", "signedIn", "stampTraces", "stampAlso", "videoFrom", "htmlMoments", "mask", "htmlMask", "safeParams"];
/** Stops at the first of these settings that can't work, in one sentence. */
export declare function checkSettings(use: Record<string, unknown>, names?: string[]): void;
/** Stops at an option the reporter doesn't have, when it is one of ours misspelt. Newer versions of Playwright hand their own to every reporter. */
export declare function checkOptions(given: object, known: readonly string[]): void;
/** Someone the flow calls almost, but not quite, like a person it knows. Numbers tell people apart on purpose. */
export declare function almost(name: string, known: Iterable<string>): string | undefined;
