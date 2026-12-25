import type { ProvenFlow } from "./types.js";
/** What a proof is called, and which one a name means. Any name the tool prints is one it takes. */
export declare function nameOf(flow: ProvenFlow): string;
export declare function isNamed(flow: ProvenFlow, asked: string): boolean;
/** Every proof this names, or, when it names none, those whose name has it in it. */
export declare function named(flows: ProvenFlow[], asked: string): ProvenFlow[];
/** The names of these proofs, each different: two of one name say their project. */
export declare function listed(flows: ProvenFlow[]): string;
export declare function noneNamed(flows: ProvenFlow[], asked: string): string;
