import type { Listed } from "../lister.js";
import { Mistake } from "../mistake.js";
/** Not a mistake for a command that does without. */
export declare class NoConfig extends Mistake {
}
/** Whether the config in this folder is found without being named, from the folder it is in. */
export declare function isFound(inside: string): boolean;
/** The config to use from `from`, for the flows that were named: there or under it, or else in or under a folder it is in, up to the repo's. */
export declare function configFrom(from: string, names?: string[]): string;
export declare function configAt(path: string, from: string): string;
export interface Flow {
    /** The file, in full. */
    file: string;
    projects: string[];
}
/** Flows in the projects' folders that the config leaves out. */
export declare function leftOut({ projects }: Listed): string[];
/** The flows a config runs, and in which of its projects. */
export declare function flowsOf({ projects }: Listed): Flow[];
/** A flow's name is its file's. When two have the same one, as much of the folders as tells them apart comes before it. */
export declare function nameOfFlow(file: string, all: string[]): string;
export interface Homes {
    cwd: string;
    /** The config's folder. */
    home: string;
    /** Those of its projects. */
    folders: string[];
}
/** The files that what was typed names: a path from here, a path from the flows' folder, or the end of one. */
export declare function called(asked: string, all: string[], { cwd, home, folders }: Homes): string[];
