import type { ProofRecord, ProvenFlow } from "./types.js";
export declare function runFolderName(startedAt: Date, against: string): string;
export declare function flowName(specFile: string): string;
export interface Ending {
    flow: string;
    title: string;
    project: string;
    passed: boolean;
    error: string | undefined;
    record: ProofRecord;
    video: string | undefined;
    extraVideos: string[];
}
export declare function provenFlow(ending: Ending): ProvenFlow;
