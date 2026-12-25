import type { VariationOptions } from "./proof.js";
import type { Secret } from "./hidden.js";
import type { ProvenFlow } from "./types.js";
/** A variation's description (what it does and expects), when the table entry names one. */
export declare function descriptionOf(value: unknown): string | undefined;
/** A variation's explicit title, when the table entry gives one. */
export declare function titleFieldOf(value: unknown): string | undefined;
/** A table key as a readable heading: "caller-is-not-allowed" becomes "Caller Is Not Allowed". */
export declare function titleOf(name: string): string;
export declare function choicesOf(value: unknown): VariationOptions;
/** A field, or an option of the claim, that was surely meant to be one that does something: what was typed, and what was meant. */
export declare function misspeltField(value: unknown): [string, string] | undefined;
/** What a variation sets, as text: a plain object's simple fields. One named like a secret is not shown. */
export declare function paramsOf(value: unknown): Record<string, string> | undefined;
/** The values of a variation's fields that are named like a secret, however deep they are. */
export declare function secretsOf(value: unknown): Secret[];
/** The flows of a run in order, with the variations of one claim (same file and project) together. */
export type Shown = {
    flow: ProvenFlow;
} | {
    group: string;
    flows: ProvenFlow[];
};
/**
 * The first step (counted from 0) whose text is not the same in every flow: where the variations
 * stop sharing steps. Undefined when they all take the same steps, or there is only one.
 */
export declare function forkOf(flows: ProvenFlow[]): number | undefined;
/** Puts the flows in showing order: each claim's variations together, where its first one ran. */
export declare function shownOf(flows: ProvenFlow[]): Shown[];
/** Marks each variation with where its group forks, from the steps every variation took. */
export declare function withForks(flows: ProvenFlow[]): ProvenFlow[];
