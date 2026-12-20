function shownAsText(value) {
    return ["string", "number", "boolean", "bigint"].includes(typeof value);
}
/** A variation's description, when the table entry names one. */
export function descriptionOf(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value))
        return undefined;
    const description = value.description;
    if (typeof description !== "string")
        return undefined;
    const text = description.trim();
    return text === "" ? undefined : text;
}
/** What a variation sets, as text: a plain object's simple fields, or the value itself. */
export function paramsOf(value) {
    if (shownAsText(value))
        return { value: String(value) };
    if (value === null || typeof value !== "object" || Array.isArray(value))
        return undefined;
    const params = {};
    for (const [key, field] of Object.entries(value)) {
        if (key === "description")
            continue;
        if (shownAsText(field))
            params[key] = String(field);
    }
    return Object.keys(params).length > 0 ? params : undefined;
}
function keyOf(flow) {
    return flow.scenario && [flow.flow, flow.project, flow.scenario.group].join("\u0000");
}
function stepTexts(flow) {
    return flow.events.filter((event) => event.kind === "step").map((event) => event.text);
}
/**
 * The first step (counted from 0) whose text is not the same in every flow: where the variations
 * stop sharing steps. Undefined when they all take the same steps, or there is only one.
 */
export function forkOf(flows) {
    if (flows.length < 2)
        return undefined;
    const steps = flows.map(stepTexts);
    const longest = Math.max(...steps.map((each) => each.length));
    for (let at = 0; at < longest; at += 1) {
        const first = steps[0]?.[at];
        if (steps.some((each) => each[at] !== first))
            return at;
    }
    return undefined;
}
/** Puts the flows in showing order: each claim's variations together, where its first one ran. */
export function shownOf(flows) {
    const shown = [];
    const groups = new Map();
    for (const flow of flows) {
        const key = keyOf(flow);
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
export function withForks(flows) {
    const forks = new Map();
    for (const each of shownOf(flows)) {
        if (!("group" in each))
            continue;
        const at = forkOf(each.flows);
        if (at !== undefined)
            for (const flow of each.flows)
                forks.set(flow, at);
    }
    return flows.map((flow) => {
        const at = forks.get(flow);
        return at === undefined || flow.scenario === undefined
            ? flow
            : { ...flow, scenario: { ...flow.scenario, forksAt: at } };
    });
}
