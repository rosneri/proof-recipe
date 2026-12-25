import type { ProvenFlow } from "./types.js";

/** What a proof is called, and which one a name means. Any name the tool prints is one it takes. */

export function nameOf(flow: ProvenFlow): string {
  return flow.scenario && !flow.title.endsWith(flow.scenario.name) ? `${flow.title} (${flow.scenario.name})` : flow.title;
}

function namesOf(flow: ProvenFlow): string[] {
  const { scenario, title, project } = flow;
  const names: (string | undefined)[] = [
    title,
    nameOf(flow),
    `${title} (${scenario?.name ?? ""})`,
    flow.flow,
    `${flow.flow}.proof.ts`,
    flow.id,
    ...(scenario ? [scenario.name, scenario.title, scenario.group, `${scenario.group} › ${scenario.name}`, `${flow.flow}/${scenario.name}`] : []),
  ];
  // The terminal says the project behind a title, and the project alone tells two apart.
  return names.flatMap((name) => (name === undefined ? [] : [name, `${name} (${project})`]));
}

const plain = (text: string): string => text.toLowerCase().replace(/[“”"]/g, "").replace(/\s+/g, " ").trim();

export function isNamed(flow: ProvenFlow, asked: string): boolean {
  return namesOf(flow).some((name) => plain(name) === plain(asked));
}

/** Every proof this names, or, when it names none, those whose name has it in it. */
export function named(flows: ProvenFlow[], asked: string): ProvenFlow[] {
  const exact: ProvenFlow[] = flows.filter((flow) => isNamed(flow, asked));
  return exact.length > 0 ? exact : flows.filter((flow) => [flow.flow, flow.title].some((name) => plain(name).includes(plain(asked))));
}

/** The names of these proofs, each different: two of one name say their project. */
export function listed(flows: ProvenFlow[]): string {
  const names: string[] = flows.map(nameOf);
  return flows.map((flow, index) => (names.filter((each) => each === names[index]).length > 1 ? `${names[index]!} (${flow.project})` : names[index]!)).join("; ");
}

export function noneNamed(flows: ProvenFlow[], asked: string): string {
  return `No proof is called "${asked}". There are: ${listed(flows)}`;
}
