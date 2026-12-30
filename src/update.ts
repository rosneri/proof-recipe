import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { basename, dirname, isAbsolute, join, normalize, resolve } from "node:path";
import { contentsText, isUnsafe } from "./contents.js";
import { madeWith } from "./made.js";
import { Mistake } from "./mistake.js";
import { nameOf, noneNamed, isNamed } from "./named.js";
import { exportsOf, filmsOf, mostInlined, stillsOf, picturesOf, sizeOf, writeWhole } from "./media.js";
import { broughtUp } from "./older.js";
import { pageOf, readPlayer, type PlayerData } from "./player.js";
import { dataOf, type InlinedPicture } from "./pictures.js";
import { withForks } from "./scenarios.js";
import { isAlive } from "./alive.js";
import { beforeOf, changesOf } from "./changes.js";
import { counted, headlinesOf, stampOf } from "./result.js";
import { notesEnd, summaryOf } from "./summary.js";
import { findShaped, placesOf, readable } from "./search.js";
import { runFormat, type Found, type ProofRun, type ProvenFlow, type RunStamp } from "./types.js";

/** Changes chosen proofs of a built player and leaves every other one as it was. */

export interface Merge {
  player: PlayerData;
  /** What is different in each proof that was recorded again, or got the recording it is compared with. */
  changes: Map<string, string[]>;
  /** Proofs that have an earlier recording beside them now, to compare with. */
  compared: string[];
  /** Titles of the proofs that were recorded again, added, taken out, and left alone. */
  replaced: string[];
  added: string[];
  removed: string[];
  /** Proofs that did not run this time, so the player keeps their earlier recording. */
  ignored: string[];
  /** Proofs the player has a newer recording of. */
  older: string[];
  /** Incoming files that had to be renamed to not write over one the player's folder has. */
  renamed: Map<string, string>;
  /** The proofs that left the player, and the ones that came into it (under their new file names). */
  dropped: ProvenFlow[];
  incoming: ProvenFlow[];
}

/** One proof and its earlier tries, which go where it goes. */
interface Proof {
  flow: ProvenFlow;
  tries: Proof[];
}

/** The files a proof points at, relative to its run folder. */
function filesOf(flow: ProvenFlow): string[] {
  return [
    ...filmsOf([flow]),
    ...stillsOf(flow),
    ...flow.events.flatMap((event) => [event.shot, event.html, ...(event.also ?? []).map((other) => other.shot)].filter((file): file is string => file !== undefined)),
  ];
}

function allFlows(proofs: Proof[]): ProvenFlow[] {
  return proofs.flatMap((each) => [each.flow, ...each.tries.map((before) => before.flow)]);
}

/** The same test: its project, file and full title. Players from before that was written down are matched by what they have. */
function isSame(a: ProvenFlow, b: ProvenFlow): boolean {
  if (a.id !== undefined && b.id !== undefined) return a.id === b.id;
  const key = (flow: ProvenFlow): string => JSON.stringify([flow.flow, flow.project, flow.scenario?.group ?? flow.title, flow.scenario?.name ?? ""]);
  return key(a) === key(b);
}

function proofsOf(player: PlayerData): Proof[] {
  const proofs: Proof[] = [];
  player.run.flows.forEach((flow) => {
    const proof: Proof = { flow, tries: [] };
    const latest: Proof | undefined = proofs.at(-1);
    if (flow.triedAgain && latest) latest.tries.push(proof);
    else proofs.push(proof);
  });
  return proofs;
}

function renamedProof(proof: Proof, renamed: Map<string, string>, stamp: RunStamp): Proof {
  const to = (file: string): string => renamed.get(file) ?? file;
  const { flow } = proof;
  return {
    tries: proof.tries.map((each) => renamedProof(each, renamed, stamp)),
    flow: {
      ...flow,
      recorded: flow.recorded ?? stamp,
      ...(flow.video !== undefined && { video: to(flow.video) }),
      extraVideos: flow.extraVideos.map(to),
      ...(flow.clips && { clips: flow.clips.map((clip) => ({ ...clip, ...(clip.file !== undefined && { file: to(clip.file) }) })) }),
      ...(flow.touches && { touches: flow.touches.map((touch) => ({ ...touch, ...(touch.shot !== undefined && { shot: to(touch.shot) }) })) }),
      events: flow.events.map((event) => ({
        ...event,
        ...(event.shot !== undefined && { shot: to(event.shot) }),
        ...(event.html !== undefined && { html: to(event.html) }),
        ...(event.also && { also: event.also.map((other) => ({ ...other, ...(other.shot !== undefined && { shot: to(other.shot) }) })) }),
      })),
    },
  };
}

/** A name for `file` that is in neither set: "shots/a.png" becomes "shots/u2-a.png". */
function freeName(file: string, taken: Set<string>): string {
  const folder: string = dirname(file);
  const plain: string = basename(file).replace(/^u\d+-/, "");
  for (let n = 2; ; n += 1) {
    const name = `${folder === "." ? "" : `${folder}/`}u${n}-${plain}`;
    if (!taken.has(name)) return name;
  }
}

/** The proof as it was, to be shown beside what it is now. Its own earlier tries stay behind. */
function asBefore({ flow }: Proof): Proof {
  const { note: _, ...rest } = flow;
  return { flow: { ...rest, triedAgain: true, before: true }, tries: [] };
}

const isBefore = (each: Proof): boolean => each.flow.before === true;

/** Whether the player has this very recording already, as when an update is given twice. */
function isSameRecording(a: RunStamp, b: RunStamp): boolean {
  return a.startedAt === b.startedAt && a.baseUrl === b.baseUrl && a.commit === b.commit;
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

const didNotRun = "From an earlier run. It did not run this time.";

/** A proof that did not run, or was skipped on its way, says nothing about the one that is there. */
function ran(flow: ProvenFlow): boolean {
  return flow.verdict !== "skipped" && flow.verdict !== "unrun";
}

function without<K extends keyof ProvenFlow>(flow: ProvenFlow, key: K): ProvenFlow {
  const { [key]: _, ...rest } = flow;
  return rest as ProvenFlow;
}

/**
 * Puts `incoming`'s proofs into `base`: a proof both have is replaced where it stands by the newer
 * recording, a new one is added at the end, and `remove` takes proofs out by name. Nothing else
 * changes. `onDisk` names files the player's folder already has. With `as` "before", `incoming`'s proofs
 * are what `base`'s are compared with, and with "now" the ones they replace are.
 */
export function mergeProofs(base: PlayerData, incoming: PlayerData | undefined, remove: string[] = [], onDisk: (file: string) => boolean = () => false, as?: "before" | "now"): Merge {
  let proofs: Proof[] = proofsOf(base);
  const removed: string[] = [];
  const dropped: ProvenFlow[] = [];
  for (const asked of remove) {
    const gone: Proof[] = proofs.filter((each) => isNamed(each.flow, asked));
    if (gone.length === 0) throw new Mistake(noneNamed(proofs.map((each) => each.flow), asked));
    removed.push(...gone.map((each) => nameOf(each.flow)));
    dropped.push(...allFlows(gone));
    const names: string[] = gone.map((each) => `“${nameOf(each.flow)}”`);
    // A guess about a proof that is gone has been settled.
    proofs = proofs
      .filter((each) => !gone.includes(each))
      .map((each) => (names.some((name) => each.flow.note?.includes(name)) ? { ...each, flow: without(each.flow, "note") } : each));
  }

  const baseStamp: RunStamp = stampOf(base.run);
  const newStamp: RunStamp | undefined = incoming && stampOf(incoming.run);
  const arriving: Proof[] = incoming ? proofsOf(incoming) : [];

  // Incoming files get names nothing in the folder has, so nothing is written over.
  const used = new Set([...base.run.flows.flatMap(filesOf), ...allFlows(arriving).flatMap(filesOf)]);
  const theirs = new Set(base.run.flows.flatMap(filesOf));
  const renamed = new Map<string, string>();
  for (const file of new Set(allFlows(arriving).flatMap(filesOf))) {
    if (!theirs.has(file) && !onDisk(file)) continue;
    let name: string = freeName(file, used);
    while (onDisk(name)) {
      used.add(name);
      name = freeName(file, used);
    }
    used.add(name);
    renamed.set(file, name);
  }

  const replaced: string[] = [];
  const added: string[] = [];
  const ignored: string[] = [];
  const older: string[] = [];
  const entered: Proof[] = [];
  const changes = new Map<string, string[]>();
  const compared: string[] = [];
  const kept = [...proofs];
  for (const each of arriving) {
    const fresh: Proof = renamedProof(each, renamed, newStamp ?? baseStamp);
    const at: number = proofs.findIndex((old) => isSame(old.flow, each.flow));
    const before: Proof | undefined = proofs[at];
    if (as === "before") {
      if (!before || !ran(each.flow)) continue;
      const earlier: Proof = asBefore(fresh);
      if ((before.flow.recorded ?? baseStamp).startedAt === earlier.flow.recorded!.startedAt) throw new Mistake("The proofs to compare with are the same recordings. Give the run that was made on the version before.");
      dropped.push(...allFlows(before.tries.filter(isBefore)));
      proofs[at] = { ...before, tries: [...before.tries.filter((one) => !isBefore(one)), earlier] };
      entered.push(earlier);
      compared.push(nameOf(before.flow));
      changes.set(nameOf(before.flow), [changesOf(earlier.flow, before.flow).said, ...changesOf(earlier.flow, before.flow).lines]);
    } else if (before && !ran(each.flow) && ran(before.flow)) {
      ignored.push(nameOf(each.flow));
      proofs[at] = { ...before, flow: { ...before.flow, note: didNotRun } };
    } else if (before && Date.parse((before.flow.recorded ?? baseStamp).startedAt) > Date.parse((each.flow.recorded ?? newStamp ?? baseStamp).startedAt)) {
      older.push(nameOf(each.flow));
    } else if (before) {
      const stamp: RunStamp = before.flow.recorded ?? baseStamp;
      const isAgain: boolean = isSameRecording(stamp, fresh.flow.recorded!);
      // What it is compared with stays, until it is asked that something else takes its place.
      const old: Proof[] = as === "now" && !isAgain ? [asBefore({ ...before, flow: { ...before.flow, recorded: stamp } })] : before.tries.filter(isBefore);
      const entering: Proof = old.length > 0 ? { ...fresh, tries: fresh.tries.filter((one) => !isBefore(one)) } : fresh;
      const beside: Proof | undefined = [...entering.tries, ...old].find(isBefore);
      replaced.push(nameOf(each.flow));
      if (beside) compared.push(nameOf(each.flow));
      if (beside || !isAgain) {
        const { said, lines } = changesOf((beside ?? before).flow, fresh.flow);
        changes.set(nameOf(each.flow), [said, ...lines]);
      }
      const staying = new Set(allFlows(old).flatMap(filesOf));
      dropped.push(...allFlows([before]).filter((flow) => !filesOf(flow).some((file) => staying.has(file))));
      proofs[at] = { ...entering, tries: [...entering.tries, ...old] };
      entered.push(entering);
    } else {
      added.push(nameOf(each.flow));
      proofs.push(fresh);
      entered.push(fresh);
    }
  }

  // A test that was renamed looks like one that is gone and one that is new. That is a guess, so
  // both stay and both say so.
  for (const fresh of entered.filter((each) => added.includes(nameOf(each.flow)))) {
    const sameFile = (flow: ProvenFlow): boolean => flow.flow === fresh.flow.flow && flow.project === fresh.flow.project;
    const left: Proof[] = kept.filter((old) => sameFile(old.flow) && !arriving.some((each) => isSame(each.flow, old.flow)));
    const news: Proof[] = entered.filter((each) => sameFile(each.flow) && added.includes(nameOf(each.flow)));
    const [old] = left;
    if (left.length !== 1 || news.length !== 1 || !old) continue;
    const noted = (proof: Proof, note: string): void => {
      const index: number = proofs.findIndex((each) => isSame(each.flow, proof.flow));
      const one: Proof | undefined = proofs[index];
      if (one) proofs[index] = { ...one, flow: { ...one.flow, note } };
    };
    noted(fresh, `This may be “${nameOf(old.flow)}” under a new name. Both are here.`);
    noted(old, `“${nameOf(fresh.flow)}” may be the new name of this proof. Both are here.`);
  }

  // The newest run is what the player speaks for. A proof from any other run carries its own stamp.
  const incomingIsNewer: boolean = as !== "before" && newStamp !== undefined && Date.parse(newStamp.startedAt) >= Date.parse(baseStamp.startedAt) && entered.length > 0;
  const header: RunStamp = incomingIsNewer && newStamp ? newStamp : baseStamp;
  const isHeader = (stamp: RunStamp): boolean => JSON.stringify(stampOf(stamp)) === JSON.stringify(stampOf(header));
  const placed: Proof[] = proofs.flatMap((each) => [each, ...each.tries]);
  const flows: ProvenFlow[] = reforked(
    placed.map(({ flow }) => {
      const stamp: RunStamp = flow.recorded ?? baseStamp;
      return isHeader(stamp) ? without(flow, "recorded") : { ...flow, recorded: stamp };
    }),
  );

  const wanted = new Set(flows.flatMap(filesOf));
  const pick = <T extends { file: string }>(old: T[], fromNew: T[]): T[] => {
    const byFile = new Map<string, T>(old.map((each) => [each.file, each]));
    for (const each of fromNew) byFile.set(renamed.get(each.file) ?? each.file, { ...each, file: renamed.get(each.file) ?? each.file });
    return [...byFile.values()].filter((each) => wanted.has(each.file));
  };
  const speaks: ProofRun = (incomingIsNewer ? incoming : base)?.run ?? base.run;
  // A player keeps what it is about until a run says something else.
  const title: string | undefined = speaks.title ?? base.run.title;
  const link: string | undefined = speaks.link ?? (speaks.title === undefined ? base.run.link : undefined);
  const others: number | undefined = (incomingIsNewer ? incoming : base)?.run.otherFailures;

  const theme: string | undefined = (incomingIsNewer ? incoming?.theme : undefined) ?? base.theme;

  return {
    player: {
      ...(theme !== undefined && { theme }),
      run: { format: runFormat, ...(title !== undefined && { title }), ...(link !== undefined && { link }), ...header, madeWith, ...(base.run.unfinished && { unfinished: base.run.unfinished }), ...(others !== undefined && { otherFailures: others }), flows },
      pages: pick(base.pages, incoming?.pages ?? []),
      media: pick(base.media, incoming?.media ?? []),
      pictures: pick(base.pictures, incoming?.pictures ?? []),
    },
    changes,
    compared,
    replaced,
    added,
    removed,
    ignored,
    older,
    renamed,
    dropped,
    incoming: allFlows(entered),
  };
}

export interface UpdateOptions {
  /** A run folder (or its index.html) whose proofs go into the player. */
  from?: string;
  /** Proofs to take out, by title, flow, variation or "flow/variation". */
  remove?: string[];
  /** Keep what `from` replaces beside it as "before", to compare with. */
  keepBefore?: boolean;
  /** A run or player of the version before: its recordings stand beside the player's own as "before". Goes without `from`. */
  before?: string;
  /** The player was made just now by this program, so nothing of it has to be put aside. */
  fresh?: boolean;
  /** Looks through an earlier recording for what the run that made this player must not show. */
  look?: (flow: ProvenFlow, pageOf: (file: string) => string) => ProvenFlow;
}

export interface Update extends Pick<Merge, "changes" | "compared" | "replaced" | "added" | "removed" | "ignored" | "older"> {
  index: string;
  /** What the updated player comes to: "4 proved, 1 failed". */
  headline: string;
  /** What the updated player carries, for whoever sends it. */
  contents: string;
  /** A secret of its run is in it. */
  unsafe: boolean;
  /** Where the previous player and the files it alone used were moved. */
  backup: string;
  /** When recordings to compare with were put in: the proofs there was none for. */
  alone: string[];
  /** The recordings are too large for one page together, so they are beside it. */
  apart: boolean;
  /** Proofs with no exported video in videos/, though the player's folder keeps them. */
  unexported: string[];
}

/** The page of the player at `path`: the file itself, whatever it is called, or the index.html of a folder. */
export function playerPage(path: string): string {
  const full: string = resolve(path);
  if (!existsSync(full)) throw new Mistake(`No proof player in ${full}: there is no such file or folder.`);
  const page: string = statSync(full).isFile() ? full : join(full, "index.html");
  if (!existsSync(page)) throw new Mistake(`No proof player in ${full}.`);
  return page;
}

/** The folder of the player at `path` (its folder or index.html), or an error that says there is none. */
export function playerFolder(path: string): string {
  const page: string = playerPage(path);
  if (basename(page) !== "index.html") throw new Mistake(`${page} is not the index.html of a run's folder. Only a player with its folder can be updated.`);
  readFrom(page);
  return dirname(page);
}

/** Reads a player. A file name in it that leads out of its folder is refused: a player can come from anyone. */
export function readFrom(path: string): PlayerData {
  const page: string = playerPage(path);
  const folder: string = dirname(page);
  const player: PlayerData = broughtUp(readPlayer(readFileSync(page, "utf8")));
  for (const file of player.run.flows.flatMap(filesOf)) {
    if (typeof file !== "string" || file === "" || isAbsolute(file) || /^[a-z]+:/i.test(file) || normalize(file).split(/[\\/]/).includes("..")) {
      throw new Mistake(`The player in ${folder} names a file outside its folder: ${file}`);
    }
  }
  return player;
}

/** Runs `work` while no other update can change the same player. */
function alone<T>(folder: string, work: () => T): T {
  const lock: string = join(folder, ".updating");
  const claim = (): number | undefined => {
    try {
      return openSync(lock, "wx");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      return undefined;
    }
  };
  let held: number | undefined = claim();
  if (held === undefined && !isAlive(Number(readFileSync(lock, "utf8")))) {
    // Left behind by an update that was killed.
    rmSync(lock, { force: true });
    held = claim();
  }
  if (held === undefined) throw new Mistake(`Another update of ${folder} is running. Try again when it has ended.`);
  try {
    writeSync(held, String(process.pid));
    return work();
  } finally {
    closeSync(held);
    rmSync(lock, { force: true });
  }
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
function notesOf(summary: string, run: ProofRun): string {
  const lines: string[] = summary.split(/\r?\n/);
  const marked: number = lines.indexOf(notesEnd);
  if (marked !== -1) {
    // What the tool itself says there is about the run before, and is said anew.
    const ours = new Set(summaryOf(run).split(notesEnd)[0]!.split("\n").filter((line) => line !== ""));
    // Earlier versions said it a little otherwise.
    const old = /^(# (\d+ (proved|failed|skipped|did not|not|made|was)\b.*|Nothing was proved.*|No proofs.*)|Against .*, \d{4}-\d\d-\d\dT[\d:.]+Z\.|Kept from earlier runs: .*|\d+ other tests? that (doesn't|don't) use proof failed in the same run\.)$/;
    const isSame: boolean = lines.slice(0, marked).some((line) => line.startsWith("# ") && ours.has(line));
    const isOurs = (line: string): boolean => ours.has(line) || (!isSame && old.test(line));
    return lines.slice(0, marked).filter((line) => !isOurs(line)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  const start: number = lines.findIndex((line) => line.startsWith("Proved "));
  const end: number = lines.findIndex((line, at) => at > start && /^- \*\*.*(proved|failed)/.test(line));
  return start === -1 || end === -1 ? "" : lines.slice(start + 1, end).join("\n").trim();
}

/** What was taken out may be what must not be sent, so it goes beside the player's folder and out of git. */
function backupFolder(folder: string): string {
  const all = `${folder}.replaced`;
  mkdirSync(all, { recursive: true });
  if (!existsSync(join(all, ".gitignore"))) writeWhole(join(all, ".gitignore"), "*\n");
  const stamp: string = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").replace(".", "-").replace("Z", "");
  const backup: string = join(all, stamp);
  mkdirSync(backup, { recursive: true });
  return backup;
}

/** The pictures these proofs show that aren't in the page yet, from the folder beside it. */
function missingPictures(folder: string, flows: ProvenFlow[], inside: InlinedPicture[]): InlinedPicture[] {
  const known = new Set(inside.map((each) => each.file));
  return picturesOf(flows).flatMap((file) => {
    if (known.has(file) || !existsSync(join(folder, file))) return [];
    return [{ file, data: `${dataOf(file)}${readFileSync(join(folder, file)).toString("base64")}` }];
  });
}

/** Updates the player in `target` in place. What it replaces is moved out of its folder, not deleted. */
export function updateProofs(target: string, options: UpdateOptions): Update {
  const folder: string = playerFolder(target);
  const given: string | undefined = options.before ?? options.from;
  const source: string | undefined = given === undefined ? undefined : playerPage(given);
  if (source === join(folder, "index.html")) throw new Mistake("The run and the player to update are the same folder.");
  if (options.before !== undefined && (options.from !== undefined || options.remove?.length)) throw new Mistake("Put the earlier recordings in by themselves: before goes without from and remove.");
  if (source === undefined && !options.remove?.length) throw new Mistake("Give a run to take proofs from, or proofs to remove.");
  return alone(folder, () => updated(folder, source, options));
}

/** When every proof that is left ran at one other time and place, that is what the player is of. */
function asRecorded(run: ProofRun): ProofRun {
  const [first, ...rest] = counted(run.flows).map(({ recorded }) => recorded);
  if (!first || rest.some((each) => JSON.stringify(each) !== JSON.stringify(first))) return run;
  const { commitNote: _, ...bare } = run;
  return { ...bare, ...first, flows: run.flows.map((flow) => (flow.before ? { ...flow, recorded: flow.recorded ?? stampOf(run) } : without(flow, "recorded"))) };
}

function updated(folder: string, page: string | undefined, { remove, keepBefore, before, fresh, look }: UpdateOptions): Update {
  const source: string | undefined = page && dirname(page);
  const base: PlayerData = readFrom(folder);
  const coming: PlayerData | undefined = page === undefined ? undefined : readFrom(page);
  if (coming && look) {
    const htmlOf = new Map(coming.pages.map(({ file, html }) => [file, html]));
    coming.run = { ...coming.run, flows: coming.run.flows.map((flow) => look(flow, (file) => htmlOf.get(file) ?? textAt(join(source!, file)))) };
  }
  const merge: Merge = mergeProofs(base, coming, remove, (file) => existsSync(join(folder, file)), before !== undefined ? "before" : keepBefore ? "now" : undefined);
  const { changes, compared, replaced, added, removed, ignored, older } = merge;
  let { run } = merge.player;
  if (run.flows.length === 0) throw new Mistake("That would leave no proof in the player.");
  run = asRecorded(run);

  const unpaired: string[] = before === undefined ? [] : counted(run.flows).filter((flow) => beforeOf(run.flows, flow) === undefined).map(nameOf);
  const { now, kept } = headlinesOf(run);
  const headline: string = kept === undefined ? now : `${now} (kept from earlier runs: ${kept})`;
  const index: string = join(folder, "index.html");
  const nothingNew: boolean = !replaced.length && !added.length && !removed.length && !compared.length;
  if (nothingNew && !ignored.length) {
    return { changes, compared, replaced, added, removed, ignored, older, index, headline, contents: contentsText(base.run), unsafe: isUnsafe(base.run), backup: "", alone: unpaired, apart: false, unexported: [] };
  }

  // First everything new, under names nothing has. Then the page, in one move. Only then does
  // what it no longer shows go, so an update that is cut off leaves a whole player.
  if (source !== undefined) {
    const original = new Map([...merge.renamed].map(([from, to]) => [to, from]));
    for (const file of new Set(merge.incoming.flatMap(filesOf))) {
      const from: string = original.get(file) ?? file;
      copy(join(source, from), join(folder, file));
      if (!file.endsWith(".webm")) continue;
      const exported: string[] = exportsOf(file);
      exportsOf(from).forEach((video, index) => copy(join(source, video), join(folder, exported[index]!)));
    }
  }
  // A player that was made a moment ago is in no one's hands yet.
  const backup: string = fresh ? "" : backupFolder(folder);
  if (!fresh) for (const file of ["index.html", "summary.md", "run.json"]) copy(join(folder, file), join(backup, file));

  const summaryPath: string = join(folder, "summary.md");
  const notes: string = existsSync(summaryPath) ? notesOf(readFileSync(summaryPath, "utf8"), base.run) : "";
  const pictures: InlinedPicture[] = [...merge.player.pictures, ...(merge.player.media.length > 0 ? missingPictures(folder, run.flows, merge.player.pictures) : [])];
  // Two runs that fit in a page each may not fit in one together.
  const fits: boolean = !fresh || merge.player.media.reduce((total, each) => total + each.base64.length * 0.75, 0) <= mostInlined;
  if (!fits) {
    for (const { file, base64 } of merge.player.media) {
      mkdirSync(dirname(join(folder, file)), { recursive: true });
      if (!existsSync(join(folder, file))) writeFileSync(join(folder, file), Buffer.from(base64, "base64"));
    }
  }
  const whole: PlayerData = { ...merge.player, pictures, ...(!fits && { media: [] }) };
  const beside: number = sizeOf(folder, filmsOf(run.flows).filter((file) => !whole.media.some((each) => each.file === file)));
  run = { ...run, bytes: pageOf({ ...whole, media: [] }).length + whole.media.reduce((total, each) => total + each.base64.length, 0) + beside };
  const summary: string = summaryOf(run);
  writeWhole(index, pageOf({ ...whole, run }));
  // Saved pages that were made still are written that way beside the player too.
  if (base.run.flows.some((flow) => flow.old)) {
    for (const { file, html } of whole.pages) {
      if (!existsSync(join(folder, file)) || readFileSync(join(folder, file), "utf8") === html) continue;
      copy(join(folder, file), join(backup, file));
      writeWhole(join(folder, file), html);
    }
  }
  writeWhole(summaryPath, notes ? summary.replace(notesEnd, () => `${notes}\n\n${notesEnd}`) : summary);
  writeWhole(join(folder, "run.json"), JSON.stringify(run, null, 2));

  const staying = new Set(run.flows.flatMap(filesOf));
  for (const file of new Set(merge.dropped.flatMap(filesOf))) {
    if (staying.has(file)) continue;
    move(folder, file, backup);
    if (file.endsWith(".webm")) for (const video of exportsOf(file)) move(folder, video, backup);
  }

  const unexported: string[] = existsSync(join(folder, "videos"))
    ? run.flows.filter((flow) => !flow.triedAgain && flow.video && !exportsOf(flow.video).some((video) => existsSync(join(folder, video)))).map(nameOf)
    : [];
  return { changes, compared, replaced, added, removed, ignored, older, index, headline, contents: contentsText(run), unsafe: isUnsafe(run), backup, alone: unpaired, apart: !fits, unexported };
}

/** The run a player shows. */
export function runIn(path: string): ProofRun {
  return readFrom(path).run;
}

/** Searches a player someone has. Its run is over, so only the shapes of tokens can be looked for. */
export function lookedOver(path: string): ProofRun {
  const page: string = playerPage(path);
  const folder: string = dirname(page);
  const { run, pages } = readFrom(page);
  const htmlOf = new Map(pages.map(({ file, html }) => [file, html]));
  const flows: ProvenFlow[] = run.flows.map((flow) => {
    const saved = flow.events.flatMap((event) => (event.html === undefined ? [] : [{ text: readable(htmlOf.get(event.html) ?? textAt(join(folder, event.html))), where: `the page saved at ${event.at.toFixed(1)} s` }]));
    const lookLike: Found[] = findShaped([...placesOf(flow), ...saved]);
    const { lookLike: before = [], ...rest } = flow;
    const called = lookLike.map((each) => (before.some((one) => one.name === each.name && one.harmless) ? { ...each, harmless: true as const } : each));
    return { ...rest, searched: flow.searched ?? ("shapes" as const), ...(called.length > 0 && { lookLike: called }) };
  });
  return { ...run, bytes: run.bytes ?? statSync(page).size, flows };
}

function textAt(path: string): string {
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

export function describeUpdate(update: Update): string {
  const list = (label: string, names: string[]): string[] => names.map((name) => `  ${label}: ${name}`);
  return [
    update.backup || update.compared.length > 0 ? `\nUpdated ${update.index}: ${update.headline}.` : `\n${update.index} is unchanged: ${update.headline}.`,
    ...update.replaced.flatMap((name) => [`  recorded again: ${name}`, ...(update.changes.get(name) ?? []).map((line) => `    ${line}`)]),
    ...update.compared.filter((name) => !update.replaced.includes(name)).flatMap((name) => [`  has its earlier recording beside it: ${name}`, ...(update.changes.get(name) ?? []).map((line) => `    ${line}`)]),
    ...list("nothing to compare it with, as it has no earlier recording there", update.alone),
    ...list("added", update.added),
    ...list("removed", update.removed),
    ...list("kept from an earlier run (it did not run this time)", update.ignored),
    ...list("left as it was (the player has a newer recording)", update.older),
    update.contents,
    ...(update.backup ? [`The previous player is in ${update.backup}. Don't share that folder: it holds what was taken out.`] : []),
    ...(update.unexported.length ? [`No exported video yet (proof-recipe export <player> --flow <title>): ${update.unexported.join("; ")}`] : []),
    "",
  ].join("\n");
}
