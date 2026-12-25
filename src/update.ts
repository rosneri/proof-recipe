import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { pageOf, readPlayer, type PlayerData } from "./player.js";
import { withForks } from "./scenarios.js";
import { counted, headlineOf } from "./result.js";
import { notesEnd, summaryOf } from "./summary.js";
import type { ProofRun, ProvenFlow, RunStamp } from "./types.js";

/** Changes chosen proofs of a built player and leaves every other one as it was. */

export interface Merge {
  player: PlayerData;
  /** Titles of the proofs that were recorded again, added, taken out, and left alone. */
  replaced: string[];
  added: string[];
  removed: string[];
  /** Incoming proofs that recorded nothing (skipped, or their setup failed), so they changed nothing. */
  ignored: string[];
  /** Incoming files that had to be renamed to not write over a kept proof's. */
  renamed: Map<string, string>;
  /** The proofs that left the player, and the ones that came into it (under their new file names). */
  dropped: ProvenFlow[];
  incoming: ProvenFlow[];
}

interface Proof {
  flow: ProvenFlow;
  diagram: PlayerData["diagrams"][number];
}

function nameOf(flow: ProvenFlow): string {
  return flow.scenario ? `${flow.title} (${flow.scenario.name})` : flow.title;
}

/** The files a proof points at, relative to its run folder. */
function filesOf(flow: ProvenFlow): string[] {
  return [
    ...(flow.video === undefined ? [] : [flow.video]),
    ...flow.extraVideos,
    ...flow.events.flatMap((event) => [event.shot, event.html].filter((file): file is string => file !== undefined)),
  ];
}

/**
 * How two proofs are matched, strictest first. The looser ones only match when a single proof on
 * each side fits, so a retitled proof or claim is still recognised.
 */
const keys: ((flow: ProvenFlow) => string)[] = [
  (flow) => JSON.stringify([flow.flow, flow.project, flow.scenario?.group ?? flow.title, flow.scenario?.name ?? ""]),
  (flow) => JSON.stringify([flow.flow, flow.project, flow.scenario?.name ?? ""]),
];

/** For each incoming proof, the index of the existing proof it replaces. */
function matches(base: Proof[], incoming: Proof[]): Map<Proof, number> {
  const found = new Map<Proof, number>();
  const taken = new Set<number>();
  for (const key of keys) {
    for (const each of incoming) {
      if (found.has(each)) continue;
      const wanted: string = key(each.flow);
      const at: number[] = base.flatMap((old, index) => (!taken.has(index) && key(old.flow) === wanted ? [index] : []));
      const rivals: number = incoming.filter((other) => !found.has(other) && key(other.flow) === wanted).length;
      const [only] = at;
      if (at.length !== 1 || rivals !== 1 || only === undefined) continue;
      found.set(each, only);
      taken.add(only);
    }
  }
  return found;
}

/** Whether `asked` names this proof: its title, flow file, variation, or "flow/variation". */
function isNamed(flow: ProvenFlow, asked: string): boolean {
  const names: (string | undefined)[] = [
    flow.title,
    flow.flow,
    flow.scenario?.name,
    flow.scenario?.title,
    flow.scenario && `${flow.flow}/${flow.scenario.name}`,
  ];
  return names.some((name) => name?.toLowerCase() === asked.trim().toLowerCase());
}

function stampOf({ against, baseUrl, commit, startedAt }: ProofRun): RunStamp {
  return { against, baseUrl, commit, startedAt };
}

function proofsOf(player: PlayerData): Proof[] {
  const all: Proof[] = player.run.flows.map((flow, index) => ({ flow, diagram: player.diagrams[index] ?? { sequence: "", pages: "" } }));
  const kept: ProvenFlow[] = counted(player.run.flows);
  return all.filter((each) => kept.includes(each.flow));
}

function renamedFlow(flow: ProvenFlow, renamed: Map<string, string>): ProvenFlow {
  const to = (file: string): string => renamed.get(file) ?? file;
  return {
    ...flow,
    ...(flow.video !== undefined && { video: to(flow.video) }),
    extraVideos: flow.extraVideos.map(to),
    events: flow.events.map((event) => ({
      ...event,
      ...(event.shot !== undefined && { shot: to(event.shot) }),
      ...(event.html !== undefined && { html: to(event.html) }),
    })),
  };
}

/** A name for `file` that is in neither set: "shots/a.png" becomes "shots/u2-a.png". */
function freeName(file: string, taken: Set<string>): string {
  const folder: string = dirname(file);
  for (let n = 2; ; n += 1) {
    const name = `${folder === "." ? "" : `${folder}/`}u${n}-${basename(file)}`;
    if (!taken.has(name)) return name;
  }
}

/** Forks are worked out again, since a changed variation can move where its group splits. */
function reforked(flows: ProvenFlow[]): ProvenFlow[] {
  return withForks(
    flows.map((flow) => {
      if (!flow.scenario) return flow;
      const { forksAt: _, ...scenario } = flow.scenario;
      return { ...flow, scenario };
    }),
  );
}

/**
 * Puts `incoming`'s proofs into `base`: a proof both have is replaced where it stands, a new one is
 * added at the end, and `remove` takes proofs out by name. Nothing else changes.
 */
export function mergeProofs(base: PlayerData, incoming: PlayerData | undefined, remove: string[] = []): Merge {
  let old: Proof[] = proofsOf(base);
  const removed: string[] = [];
  const dropped: ProvenFlow[] = [];
  const entered: ProvenFlow[] = [];
  for (const asked of remove) {
    const gone: Proof[] = old.filter((each) => isNamed(each.flow, asked));
    if (gone.length === 0) throw new Error(`No proof is called "${asked}". There are: ${old.map((each) => nameOf(each.flow)).join("; ")}`);
    removed.push(...gone.map((each) => nameOf(each.flow)));
    dropped.push(...gone.map((each) => each.flow));
    old = old.filter((each) => !gone.includes(each));
  }

  const recorded = (flow: ProvenFlow): boolean => flow.verdict === "proved" || flow.video !== undefined || flow.events.length > 0;
  const all: Proof[] = incoming ? proofsOf(incoming) : [];
  const ignored: string[] = all.filter((each) => !recorded(each.flow)).map((each) => nameOf(each.flow));
  const fresh: Proof[] = all.filter((each) => recorded(each.flow));
  const found = matches(old, fresh);
  const replacedAt = new Set(found.values());

  const taken = new Set(old.flatMap((each, index) => (replacedAt.has(index) ? [] : filesOf(each.flow))));
  const used = new Set([...taken, ...fresh.flatMap((each) => filesOf(each.flow))]);
  const renamed = new Map<string, string>();
  for (const file of new Set(fresh.flatMap((each) => filesOf(each.flow)))) {
    if (!taken.has(file)) continue;
    const name: string = freeName(file, used);
    used.add(name);
    renamed.set(file, name);
  }

  const proofs: Proof[] = [...old];
  const replaced: string[] = [];
  const added: string[] = [];
  const retitled = new Map<string, string>();
  for (const each of fresh) {
    let { sequence, pages } = each.diagram;
    for (const [from, to] of renamed) {
      sequence = sequence.replaceAll(from, to);
      pages = pages.replaceAll(from, to);
    }
    const flow: ProvenFlow = { ...renamedFlow(each.flow, renamed), ...(incoming && { recorded: each.flow.recorded ?? stampOf(incoming.run) }) };
    const proof: Proof = { flow, diagram: { sequence, pages } };
    entered.push(flow);
    const at: number | undefined = found.get(each);
    if (at === undefined) {
      proofs.push(proof);
      added.push(nameOf(flow));
      continue;
    }
    const before: ProvenFlow | undefined = old[at]?.flow;
    if (before?.scenario && flow.scenario && before.scenario.group !== flow.scenario.group) {
      retitled.set(JSON.stringify([before.flow, before.project, before.scenario.group]), flow.scenario.group);
    }
    proofs[at] = proof;
    if (before) dropped.push(before);
    replaced.push(nameOf(flow));
  }

  let flows: ProvenFlow[] = proofs.map(({ flow }) => {
    // A claim that was reworded keeps its untouched variations with it.
    const group: string | undefined = flow.scenario && retitled.get(JSON.stringify([flow.flow, flow.project, flow.scenario.group]));
    return group && flow.scenario ? { ...flow, scenario: { ...flow.scenario, group } } : flow;
  });
  flows = reforked(flows);

  // With nothing of the first run left, the newest run is simply the run.
  const header: RunStamp = incoming && flows.every((flow) => flow.recorded) && fresh.length === flows.length ? stampOf(incoming.run) : stampOf(base.run);
  if (incoming && fresh.length === flows.length) flows = flows.map(({ recorded: _, ...flow }) => flow);

  const wanted = new Set(flows.flatMap(filesOf));
  const pick = <T extends { file: string }>(kept: T[], fromNew: T[]): T[] => {
    const byFile = new Map<string, T>(kept.map((each) => [each.file, each]));
    for (const each of fromNew) byFile.set(renamed.get(each.file) ?? each.file, { ...each, file: renamed.get(each.file) ?? each.file });
    return [...byFile.values()].filter((each) => wanted.has(each.file));
  };

  return {
    player: {
      run: { ...header, flows },
      diagrams: proofs.map((each) => each.diagram),
      pages: pick(base.pages, incoming?.pages ?? []),
      media: pick(base.media, incoming?.media ?? []),
    },
    replaced,
    added,
    removed,
    ignored,
    renamed,
    dropped,
    incoming: entered,
  };
}

export interface UpdateOptions {
  /** A run folder (or its index.html) whose proofs go into the player. */
  from?: string;
  /** Proofs to take out, by title, flow, variation or "flow/variation". */
  remove?: string[];
}

export interface Update extends Pick<Merge, "replaced" | "added" | "removed" | "ignored"> {
  index: string;
  /** What the updated player comes to: "4 proved, 1 failed". */
  headline: string;
  /** Where the previous player and the files it alone used were moved. */
  backup: string;
  /** Proofs with no exported video in videos/, though the player's folder keeps them. */
  unexported: string[];
}

function folderOf(path: string): string {
  const full: string = resolve(path);
  const folder: string = existsSync(full) && statSync(full).isFile() ? dirname(full) : full;
  if (!existsSync(join(folder, "index.html"))) throw new Error(`No proof player in ${folder}.`);
  return folder;
}

function move(folder: string, file: string, to: string): void {
  if (!existsSync(join(folder, file))) return;
  mkdirSync(dirname(join(to, file)), { recursive: true });
  renameSync(join(folder, file), join(to, file));
}

function copy(from: string, to: string): void {
  if (!existsSync(from)) return;
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

/** Paragraphs someone added to summary.md above its list of proofs. */
function notesOf(summary: string): string {
  const lines: string[] = summary.split("\n");
  const marked: number = lines.indexOf(notesEnd);
  if (marked !== -1) {
    const about: number = lines.findIndex((line) => line.startsWith("Against "));
    return lines.slice(about + 1, marked).join("\n").trim();
  }
  const start: number = lines.findIndex((line) => line.startsWith("Proved "));
  const end: number = lines.findIndex((line, at) => at > start && /^- \*\*.*(proved|failed)/.test(line));
  return start === -1 || end === -1 ? "" : lines.slice(start + 1, end).join("\n").trim();
}

function exportedName(file: string): string {
  return join("videos", basename(file));
}

/** Updates the player in `target` in place. What it replaces is moved to `replaced/`, not deleted. */
export function updateProofs(target: string, options: UpdateOptions): Update {
  const folder: string = folderOf(target);
  const source: string | undefined = options.from === undefined ? undefined : folderOf(options.from);
  if (source === folder) throw new Error("The new run and the player to update are the same folder.");
  if (source === undefined && !options.remove?.length) throw new Error("Give a run to take proofs from, or proofs to remove.");

  const read = (from: string): PlayerData => readPlayer(readFileSync(join(from, "index.html"), "utf8"));
  const base: PlayerData = read(folder);
  const merge: Merge = mergeProofs(base, source === undefined ? undefined : read(source), options.remove);
  const { run } = merge.player;
  if (run.flows.length === 0) throw new Error("That would leave no proof in the player.");

  const unchanged = { replaced: [], added: [], removed: [] };
  const summaryPath: string = join(folder, "summary.md");
  const notes: string = existsSync(summaryPath) ? notesOf(readFileSync(summaryPath, "utf8")) : "";
  const headline: string = headlineOf(run.flows);
  const index: string = join(folder, "index.html");
  if (!merge.replaced.length && !merge.added.length && !merge.removed.length) {
    return { ...unchanged, ignored: merge.ignored, index, headline, backup: "", unexported: [] };
  }

  const stamp: string = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").replace(".", "-").replace("Z", "");
  const backup: string = join(folder, "replaced", stamp);
  mkdirSync(backup, { recursive: true });

  // Files only the outgoing proofs used move aside, before the incoming ones take their names.
  // Incoming files never share a name with a kept proof's, so anything else named by the player is kept.
  const arriving = new Set(merge.incoming.flatMap(filesOf));
  const staying = new Set(run.flows.flatMap(filesOf).filter((file) => !arriving.has(file)));
  for (const file of new Set(merge.dropped.flatMap(filesOf))) {
    if (staying.has(file)) continue;
    move(folder, file, backup);
    if (file.endsWith(".webm")) move(folder, exportedName(file), backup);
  }
  for (const file of ["index.html", "summary.md", "run.json"]) move(folder, file, backup);

  if (source !== undefined) {
    const original = new Map([...merge.renamed].map(([from, to]) => [to, from]));
    for (const file of merge.incoming.flatMap(filesOf)) {
      const from: string = original.get(file) ?? file;
      copy(join(source, from), join(folder, file));
      if (file.endsWith(".webm")) copy(join(source, exportedName(from)), join(folder, exportedName(file)));
    }
  }

  writeFileSync(index, pageOf(merge.player));
  const summary: string = summaryOf(run);
  writeFileSync(summaryPath, notes ? summary.replace(notesEnd, () => `${notes}\n\n${notesEnd}`) : summary);
  writeFileSync(join(folder, "run.json"), JSON.stringify(run, null, 2));

  const unexported: string[] = existsSync(join(folder, "videos"))
    ? run.flows.filter((flow) => flow.video && !existsSync(join(folder, exportedName(flow.video)))).map(nameOf)
    : [];
  const { replaced, added, removed, ignored } = merge;
  return { replaced, added, removed, ignored, index, headline, backup, unexported };
}

export function describeUpdate(update: Update): string {
  const list = (label: string, names: string[]): string[] => names.map((name) => `  ${label}: ${name}`);
  return [
    update.backup ? `\nUpdated ${update.index}: ${update.headline}.` : `\n${update.index} is unchanged.`,
    ...list("recorded again", update.replaced),
    ...list("added", update.added),
    ...list("removed", update.removed),
    ...list("left as it was (the new run recorded nothing)", update.ignored),
    ...(update.backup ? [`The previous player is in ${update.backup}.`] : []),
    ...(update.unexported.length ? [`No exported video yet (npm run export -- <folder> --flow <title>): ${update.unexported.join("; ")}`] : []),
    "",
  ].join("\n");
}
