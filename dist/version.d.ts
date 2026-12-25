import type { RunStamp } from "./types.js";
/** Finds which version of the app a proof ran against, or says that it isn't known. */
export interface Version {
    /** A commit, or `notKnown`. */
    commit: string;
    /** How that is known, in words. */
    commitNote?: string;
}
/** The app that was found, by itself, at the address. */
export interface AppFound extends Version {
    /** The folder it runs in. */
    folder?: string;
}
export declare const notKnown = "not known";
export interface Asked {
    baseUrl: string;
    /** Said by whoever started the run. */
    commit?: string;
    /** The app's folder on this machine, when they said that. */
    appFolder?: string;
    /** The proofs' own folder. What changes in it changes nothing of the app. */
    proofs?: string;
}
/** The root of the repo a folder is in. */
export declare function topOf(folder: string): string | undefined;
/** The port, when the address is this machine. */
export declare function localPort(baseUrl: string): number | undefined;
export declare function versionOf({ baseUrl, commit, appFolder, proofs }: Asked): AppFound;
/** The same without how it is known: "commit a1b2c3d (which had changes not committed yet)". */
export declare function shortVersionText({ commit, commitNote }: Version): string;
/** "commit a1b2c3d (from the app's folder)" or "commit not known". */
export declare function versionText({ commit, commitNote }: Version): string;
/** "staging · https://… · commit a1b2c3d". */
export declare function whereText(at: RunStamp, version?: string): string;
