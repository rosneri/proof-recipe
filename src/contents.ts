import type { Found, ProofRun, ProvenFlow } from "./types.js";

/** What someone gets when a player is sent to them, in the words the player and the terminal use. */

export interface Contents {
  /** "12.4 MB, 7 proofs, 9 recordings, 3 saved pages, 41 pictures". */
  size: string;
  /** Known secrets in it: a player with one is not safe to send. */
  bad: string[];
  /** Worth a look before it is sent. */
  warnings: string[];
  /** Plain facts. */
  facts: string[];
}

function many(count: number, one: string, more: string = `${one}s`): string {
  return `${count} ${count === 1 ? one : more}`;
}

export function megabytes(bytes: number): string {
  if (bytes < 100_000) return `${Math.max(1, Math.round(bytes / 1000))} kB`;
  return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`;
}

function all(flows: ProvenFlow[], of: (flow: ProvenFlow) => string[] | undefined): string[] {
  return [...new Set(flows.flatMap((flow) => of(flow) ?? []))];
}

/** A few names, and how many more there are. */
function names(list: string[], most = 8): string {
  return list.length <= most ? list.join(", ") : `${list.slice(0, most).join(", ")} and ${list.length - most} more`;
}

function places(flow: ProvenFlow, found: Found): string {
  return `${found.name} is in “${flow.title}”: ${names(found.where, 3)}`;
}

/** What was found, once for each thing, however many proofs hold it. */
function told(flows: ProvenFlow[], of: (flow: ProvenFlow) => Found[] | undefined, skip: (name: string) => boolean): string[] {
  const seen = new Map<string, { flow: ProvenFlow; found: Found; more: number }>();
  for (const flow of flows) {
    for (const found of of(flow) ?? []) {
      if (skip(found.name)) continue;
      const known = seen.get(found.name);
      if (known) known.more += 1;
      else seen.set(found.name, { flow, found, more: 0 });
    }
  }
  return [...seen.values()].map(({ flow, found, more }) => `${places(flow, found)}${more > 0 ? `, and in ${many(more, "other proof")}` : ""}.`);
}

/** Whether a known secret is in the player that nobody has called harmless. */
export function isUnsafe(run: Pick<ProofRun, "flows" | "harmless">): boolean {
  return run.flows.some((flow) => (flow.found ?? []).some(({ name }) => !(run.harmless ?? []).includes(name)));
}

export function contentsOf(run: ProofRun): Contents {
  const { flows } = run;
  const harmless = new Set(run.harmless ?? []);
  const skip = (name: string): boolean => harmless.has(name);
  const recordings: number = new Set(flows.flatMap((flow) => (flow.clips ? flow.clips.flatMap((clip) => clip.file ?? []) : [flow.video, ...flow.extraVideos].filter((each) => each !== undefined)))).size;
  const saved: number = flows.flatMap((flow) => flow.events.filter((event) => event.html !== undefined)).length;
  const pictures: number = flows.flatMap((flow) => flow.events.flatMap((event) => [event.shot, ...(event.also ?? []).map((each) => each.shot)].filter((each) => each !== undefined))).length;
  const signedIn: string[] = all(flows, (flow) => flow.carries?.signedIn);
  const masks: string[] = all(flows, (flow) => flow.carries?.masks);
  const matched = new Set(all(flows, (flow) => flow.carries?.matched));
  const unused: string[] = masks.filter((name) => !matched.has(name));
  const notHidden: string[] = all(flows, (flow) => flow.carries?.notHidden);
  const notSearched: string[] = all(flows, (flow) => flow.carries?.notSearched);
  const safe: string[] = all(flows, (flow) => flow.carries?.safeParams);
  const dark: ProvenFlow[] = flows.filter((flow) => (flow.clips?.length ?? 0) > 0 && flow.clips!.every((clip) => clip.file === undefined));
  const bad: string[] = told(flows, (flow) => flow.found, skip);
  const unknown: number = flows.filter((flow) => !flow.triedAgain && flow.events.length > 0 && flow.searched !== "known").length;
  const looked: string =
    unknown === 0
      ? "No known secrets found in the text; pictures and recordings not searched."
      : `Pictures and recordings are not searched. ${unknown === flows.length ? "The" : `For ${many(unknown, "proof")}, the`} run's own secrets were not known here, so the text was only searched for what is shaped like a token.`;
  return {
    size: [
      ...(run.bytes === undefined ? [] : [megabytes(run.bytes)]),
      many(flows.filter((flow) => !flow.triedAgain).length, "proof"),
      many(recordings, "recording"),
      many(saved, "saved page"),
      many(pictures, "picture"),
    ].join(", "),
    bad,
    warnings: [
      ...(dark.length > 0 ? [`No recording of ${dark.length === 1 ? `“${dark[0]!.title}”` : many(dark.length, "proof")}: ${dark[0]!.clips![0]!.missing ?? "it was not filmed."}`] : []),
      ...(signedIn.length > 0 && masks.length === 0 ? ["Signed in, and no masks set. Look at what the pages show before you send it."] : []),
      ...(unused.length > 0 ? [`${unused.length === 1 ? "A mask" : "Masks"} that matched nothing: ${names(unused)}.`] : []),
      ...(notHidden.length > 0 ? [`Hidden on the pages, but too short or too common to take out of texts: ${names(notHidden)}.`] : []),
      ...told(flows, (flow) => flow.lookLike, skip).map((each) => `Something shaped like a token: ${each}`),
    ],
    facts: [
      signedIn.length > 0 ? `Signed in: ${names(signedIn)}.` : "Nobody was signed in.",
      ...(masks.length > unused.length ? [`Masked: ${names(masks.filter((name) => matched.has(name)))}.`] : []),
      ...(safe.length > 0 ? [`Address parameters shown with their values: ${names(safe)}.`] : []),
      ...(bad.length > 0 ? [] : [looked]),
      ...(notSearched.length > 0 ? [`Not searched for, because they don't look like a sign-in: ${names(notSearched)}.`] : []),
      ...(harmless.size > 0 ? [`Called harmless by whoever ran it: ${names([...harmless])}.`] : []),
    ],
  };
}

/** The same for the terminal. */
export function contentsText(run: ProofRun): string {
  const { size, bad, warnings, facts } = contentsOf(run);
  return [
    `What the file carries: ${size}.`,
    ...facts.map((each) => `  ${each}`),
    ...warnings.map((each) => `  ! ${each}`),
    ...(bad.length > 0 ? ["✕ Not safe to send:", ...bad.map((each) => `  ✕ ${each}`), "  Mask it, or if it is harmless say so by its name: --harmless '<name>'."] : []),
  ].join("\n");
}
