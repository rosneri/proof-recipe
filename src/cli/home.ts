import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import * as paths from "node:path";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import type { Listed, Pattern } from "../lister.js";
import { Mistake } from "../mistake.js";

/** Where the proofs are: the folder with the config, and the flows in it. */

const configs: string[] = ["ts", "mts", "cts", "js", "mjs", "cjs"].map((kind) => `proof.config.${kind}`);
const flowFile = /\.proof\.[cm]?[jt]sx?$/;
/** Not a mistake for a command that does without. */
export class NoConfig extends Mistake {}

/** Where no config is looked for. */
const notOurs = /^(node_modules|out|dist|build|test-results|playwright-report|videos|.*\.replaced|\..*)$/;

/** Whether the config in this folder is found without being named, from the folder it is in. */
export function isFound(inside: string): boolean {
  const folders: string[] = inside.split("/");
  return folders.length <= 3 && !folders.some((each) => notOurs.test(each));
}

function configIn(folder: string): string | undefined {
  return configs.map((name) => join(folder, name)).find((path) => existsSync(path));
}

function foldersIn(folder: string): string[] {
  try {
    return readdirSync(folder, { withFileTypes: true }).filter((each) => each.isDirectory()).map((each) => join(folder, each.name));
  } catch {
    return [];
  }
}

/** Playwright's own config, when it is the one that makes the proofs. */
function playwrightConfig(folder: string): string | undefined {
  return configs.map((name) => join(folder, name.replace("proof", "playwright"))).find((path) => existsSync(path) && /proof-recipe/.test(readFileSync(path, "utf8")));
}

function configUnder(folder: string, from: string, names: string[]): string | undefined {
  let level: string[] = [folder];
  for (let deep = 0; deep < 4; deep += 1) {
    level = level.flatMap(foldersIn).filter((each) => !notOurs.test(basename(each)));
    const found: string[] = level.flatMap((each) => configIn(each) ?? []);
    // The flow that was named may be in one of them only.
    const having: string[] = names.length === 0 ? [] : found.filter((each) => {
      const home: string = dirname(each);
      return names.every((name) => called(name.replace(/(:\d+){1,2}$/, ""), flowsIn(home), { cwd: from, home, folders: [home] }).length > 0);
    });
    if (having.length === 1) return having[0];
    if (found.length > 1) throw new Mistake(`There are ${found.length} proof folders here: ${found.map((each) => dirname(relative(from, each))).join(", ")}. Say which with --config, such as --config ${relative(from, having[0] ?? found[0]!)}`);
    if (found[0]) return found[0];
  }
  return undefined;
}

/** The config to use from `from`, for the flows that were named: there or under it, or else in or under a folder it is in, up to the repo's. */
export function configFrom(from: string, names: string[] = []): string {
  let looksUnder = true;
  for (let folder = from, last = "", inRepo = isInRepo(from); folder !== last; last = folder, folder = dirname(folder)) {
    const found: string | undefined = configIn(folder) ?? (looksUnder ? configUnder(folder, from, names) : undefined) ?? playwrightConfig(folder);
    if (found) return found;
    inRepo &&= !existsSync(join(folder, ".git"));
    looksUnder = inRepo;
  }
  throw new NoConfig("There is no proof.config.ts here. Make a proof folder first: npx proof-recipe init");
}

function isInRepo(folder: string): boolean {
  return existsSync(join(folder, ".git")) || (dirname(folder) !== folder && isInRepo(dirname(folder)));
}

export function configAt(path: string, from: string): string {
  const full: string = resolve(from, path);
  if (!existsSync(full)) throw new Mistake(`There is no config at ${path}.`);
  if (!statSync(full).isDirectory()) return full;
  const inside: string | undefined = configIn(full);
  if (!inside) throw new Mistake(`There is no proof.config.ts in ${path}.`);
  return inside;
}

/** Every flow under a folder, wherever Playwright looks for one. */
function flowsIn(folder: string): string[] {
  try {
    const here: string[] = readdirSync(folder, { withFileTypes: true }).filter((each) => each.isFile() && flowFile.test(each.name)).map((each) => join(folder, each.name));
    return [...here, ...foldersIn(folder).filter((each) => basename(each) !== "node_modules").flatMap(flowsIn)];
  } catch {
    return [];
  }
}

function fits(file: string, pattern: Pattern): boolean {
  if (typeof pattern !== "string") return new RegExp(pattern.source, pattern.flags.replace("g", "")).test(file);
  // As Playwright does it: a folder may start with a dot, and capitals are as good as small letters.
  const plain = (text: string): string => text.split(sep).join("/").replace(/(^|\/)\.(?=[^./])/g, "$1_").toLowerCase();
  const path: string = plain(file);
  // The first versions of Node 22 don't have it. Playwright decides in the end.
  const { matchesGlob } = paths as { matchesGlob?: (path: string, pattern: string) => boolean };
  return matchesGlob === undefined || matchesGlob(path, plain(pattern)) || matchesGlob(path, `**/${plain(pattern)}`);
}

export interface Flow {
  /** The file, in full. */
  file: string;
  projects: string[];
}

/** Flows in the projects' folders that the config leaves out. */
export function leftOut({ projects }: Listed): string[] {
  return [...new Set(projects.flatMap(({ folder }) => flowsIn(folder)))];
}

/** The flows a config runs, and in which of its projects. */
export function flowsOf({ projects }: Listed): Flow[] {
  const all = new Map<string, string[]>();
  for (const { name, folder, matches, ignores } of projects) {
    for (const file of flowsIn(folder)) {
      if (matches.some((each) => fits(file, each)) && !ignores.some((each) => fits(file, each))) all.set(file, [...(all.get(file) ?? []), name]);
    }
  }
  return [...all].map(([file, names]) => ({ file, projects: names })).sort((a, b) => (a.file < b.file ? -1 : 1));
}

/** A flow's name is its file's. When two have the same one, as much of the folders as tells them apart comes before it. */
export function nameOfFlow(file: string, all: string[]): string {
  const parts = (path: string): string[] => path.replace(flowFile, "").split(sep);
  const own: string[] = parts(file);
  for (let count = 1; count <= own.length; count += 1) {
    const name: string = own.slice(-count).join("/");
    if (!all.some((other) => other !== file && parts(other).slice(-count).join("/") === name)) return name;
  }
  return basename(file).replace(flowFile, "");
}

export interface Homes {
  cwd: string;
  /** The config's folder. */
  home: string;
  /** Those of its projects. */
  folders: string[];
}

/** The files that what was typed names: a path from here, a path from the flows' folder, or the end of one. */
export function called(asked: string, all: string[], { cwd, home, folders }: Homes): string[] {
  const bare = (path: string): string => path.split(sep).join("/").replace(flowFile, "");
  const name: string = bare(asked.replaceAll("\\", "/"));
  // What two projects both have is not chosen for whoever asks.
  for (const from of [[cwd], [home], folders]) {
    const exact: string[] = all.filter((file) => from.some((folder) => bare(file) === bare(resolve(folder, name))));
    if (exact.length > 0) return exact;
  }
  const end = `/${name.replace(/^\.\//, "")}`;
  return all.filter((file) => bare(file).endsWith(end));
}
