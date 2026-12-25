import { namesSecret } from "./address.js";
import { surelyMeant } from "./mistake.js";
import type { VariationOptions } from "./proof.js";
import type { Secret } from "./hidden.js";
import type { ProvenFlow } from "./types.js";

function shownAsText(value: unknown): value is string | number | boolean | bigint {
  return ["string", "number", "boolean", "bigint"].includes(typeof value);
}

function textField(value: unknown, field: string): string | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const found: unknown = (value as Record<string, unknown>)[field];
  if (typeof found !== "string") return undefined;
  const text: string = found.trim();
  return text === "" ? undefined : text;
}

/** A variation's description (what it does and expects), when the table entry names one. */
export function descriptionOf(value: unknown): string | undefined {
  return textField(value, "description");
}

/** A variation's explicit title, when the table entry gives one. */
export function titleFieldOf(value: unknown): string | undefined {
  return textField(value, "title");
}

/** A table key as a readable heading: "caller-is-not-allowed" becomes "Caller Is Not Allowed". */
export function titleOf(name: string): string {
  const words: string[] = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s_\-.]+/)
    .filter((word) => word !== "");
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

/** The fields of an entry that say how Playwright runs it, when they hold what those hold. A table may use the same words for its own. */
const choices: Record<string, (value: unknown) => boolean> = {
  use: (value) => typeof value === "object" && value !== null && !Array.isArray(value),
  tag: (value) => (Array.isArray(value) ? value : [value]).every((each) => typeof each === "string" && each.startsWith("@")),
  annotation: (value) => (Array.isArray(value) ? value : [value]).every((each) => typeof (each as { type?: unknown } | null)?.type === "string"),
  skip: (value) => typeof value === "boolean" || typeof value === "string",
  fixme: (value) => typeof value === "boolean" || typeof value === "string",
  fail: (value) => typeof value === "boolean" || typeof value === "string",
  slow: (value) => typeof value === "boolean" || typeof value === "string",
  only: (value) => typeof value === "boolean",
};

function isChoice(key: string, value: unknown): boolean {
  return choices[key]?.(value) ?? false;
}

export function choicesOf(value: unknown): VariationOptions {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key, field]) => isChoice(key, field)));
}

/** A field, or an option of the claim, that was surely meant to be one that does something: what was typed, and what was meant. */
export function misspeltField(value: unknown): [string, string] | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const known: string[] = ["description", "title", ...Object.keys(choices)];
  for (const key of Object.keys(value)) {
    const meant: string | undefined = known.includes(key) ? undefined : surelyMeant(key, known);
    const field: unknown = (value as Record<string, unknown>)[key];
    // What that one could not hold is the table's own.
    const fits: boolean = meant !== undefined && (choices[meant]?.(field) ?? typeof field === "string");
    if (meant !== undefined && fits && !(meant in value)) return [key, meant];
  }
  return undefined;
}

/** What a variation sets, as text: a plain object's simple fields. One named like a secret is not shown. */
export function paramsOf(value: unknown): Record<string, string> | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const params: Record<string, string> = {};
  for (const [key, field] of Object.entries(value)) {
    if (key === "description" || key === "title" || isChoice(key, field)) continue;
    if (shownAsText(field)) params[key] = namesSecret(key) ? "[hidden]" : String(field);
  }
  return Object.keys(params).length > 0 ? params : undefined;
}

/** The values of a variation's fields that are named like a secret, however deep they are. */
export function secretsOf(value: unknown): Secret[] {
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, field]) =>
    shownAsText(field) ? (namesSecret(key) && !["boolean"].includes(typeof field) ? [{ value: String(field), name: `"${key}" of a variation` }] : []) : secretsOf(field),
  );
}

/** The flows of a run in order, with the variations of one claim (same file and project) together. */
export type Shown = { flow: ProvenFlow } | { group: string; flows: ProvenFlow[] };

function keyOf(flow: ProvenFlow): string | undefined {
  return flow.scenario && [flow.flow, flow.project, flow.scenario.group].join("\u0000");
}

function stepTexts(flow: ProvenFlow): string[] {
  return flow.events.filter((event) => event.kind === "step").map((event) => event.text);
}

/**
 * The first step (counted from 0) whose text is not the same in every flow: where the variations
 * stop sharing steps. Undefined when they all take the same steps, or there is only one.
 */
export function forkOf(flows: ProvenFlow[]): number | undefined {
  if (flows.length < 2) return undefined;
  const steps: string[][] = flows.map(stepTexts);
  const longest: number = Math.max(...steps.map((each) => each.length));
  for (let at = 0; at < longest; at += 1) {
    const first: string | undefined = steps[0]?.[at];
    if (steps.some((each) => each[at] !== first)) return at;
  }
  return undefined;
}

/** Puts the flows in showing order: each claim's variations together, where its first one ran. */
export function shownOf(flows: ProvenFlow[]): Shown[] {
  const shown: Shown[] = [];
  const groups = new Map<string, { group: string; flows: ProvenFlow[] }>();
  for (const flow of flows) {
    const key: string | undefined = keyOf(flow);
    if (key === undefined || flow.scenario === undefined) {
      shown.push({ flow });
      continue;
    }
    const known = groups.get(key);
    if (known) {
      known.flows.push(flow);
      continue;
    }
    const group = { group: flow.scenario.group, flows: [flow] };
    groups.set(key, group);
    shown.push(group);
  }
  return shown;
}

/** Marks each variation with where its group forks, from the steps every variation took. */
export function withForks(flows: ProvenFlow[]): ProvenFlow[] {
  const forks = new Map<ProvenFlow, number>();
  // An earlier try, or the recording of the version before, is not a variation more.
  for (const each of shownOf(flows.filter((flow) => !flow.triedAgain))) {
    if (!("group" in each)) continue;
    const at: number | undefined = forkOf(each.flows);
    if (at !== undefined) for (const flow of each.flows) forks.set(flow, at);
  }
  return flows.map((flow) => {
    const at: number | undefined = forks.get(flow);
    return at === undefined || flow.scenario === undefined
      ? flow
      : { ...flow, scenario: { ...flow.scenario, forksAt: at } };
  });
}
