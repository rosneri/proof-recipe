import type { ProvenFlow } from "./types.js";

function shownAsText(value: unknown): value is string | number | boolean | bigint {
  return ["string", "number", "boolean", "bigint"].includes(typeof value);
}

/** A variation's description, when the table entry names one. */
export function descriptionOf(value: unknown): string | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const description: unknown = (value as { description?: unknown }).description;
  if (typeof description !== "string") return undefined;
  const text: string = description.trim();
  return text === "" ? undefined : text;
}

/** What a variation sets, as text: a plain object's simple fields, or the value itself. */
export function paramsOf(value: unknown): Record<string, string> | undefined {
  if (shownAsText(value)) return { value: String(value) };
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const params: Record<string, string> = {};
  for (const [key, field] of Object.entries(value)) {
    if (key === "description") continue;
    if (shownAsText(field)) params[key] = String(field);
  }
  return Object.keys(params).length > 0 ? params : undefined;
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
  for (const each of shownOf(flows)) {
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
