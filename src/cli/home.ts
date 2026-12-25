import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { Mistake } from "../mistake.js";

/** Where the proofs are: the folder with the config, and the flows in it. */

const configs: string[] = ["ts", "mts", "cts", "js", "mjs", "cjs"].map((kind) => `proof.config.${kind}`);
const flowFile = /\.proof\.[cm]?[jt]sx?$/;
const notOurs = /^(node_modules|out|dist|build|test-results|playwright-report|videos|.*\.replaced|\..*)$/;

function configIn(folder: string): string | undefined {
  return configs.map((name) => join(folder, name)).find((path) => existsSync(path));
}

function foldersIn(folder: string): string[] {
  try {
    return readdirSync(folder, { withFileTypes: true }).filter((each) => each.isDirectory() && !notOurs.test(each.name)).map((each) => join(folder, each.name));
  } catch {
    return [];
  }
}

/** Playwright's own config, when it is the one that makes the proofs. */
function playwrightConfig(folder: string): string | undefined {
  return configs.map((name) => join(folder, name.replace("proof", "playwright"))).find((path) => existsSync(path) && /proof-recipe/.test(readFileSync(path, "utf8")));
}

/** The config to use from `from`: there, in a folder under it, or in one it is in. */
export function configFrom(from: string): string {
  const here: string | undefined = configIn(from);
  if (here) return here;
  let level: string[] = [from];
  for (let deep = 0; deep < 4; deep += 1) {
    level = level.flatMap(foldersIn);
    const found: string[] = level.flatMap((folder) => configIn(folder) ?? []);
    if (found.length > 1) throw new Mistake(`There are ${found.length} proof folders here: ${found.map((each) => dirname(relative(from, each))).join(", ")}. Say which with --config, such as --config ${relative(from, found[0]!)}`);
    if (found[0]) return found[0];
  }
  for (let up = dirname(from), last = from; up !== last; last = up, up = dirname(up)) {
    const above: string | undefined = configIn(up);
    if (above) return above;
  }
  const own: string | undefined = playwrightConfig(from);
  if (own) return own;
  throw new Mistake("There is no proof.config.ts here. Make a proof folder first: npx proof-recipe init");
}

export function configAt(path: string, from: string): string {
  const full: string = resolve(from, path);
  if (!existsSync(full)) throw new Mistake(`There is no config at ${path}.`);
  if (!statSync(full).isDirectory()) return full;
  const inside: string | undefined = configIn(full);
  if (!inside) throw new Mistake(`There is no proof.config.ts in ${path}.`);
  return inside;
}

/** Every flow under a folder. */
function flowsIn(home: string): string[] {
  try {
    return [...readdirSync(home, { withFileTypes: true }).filter((each) => each.isFile() && flowFile.test(each.name)).map((each) => join(home, each.name)), ...foldersIn(home).flatMap(flowsIn)];
  } catch {
    return [];
  }
}

/** The flows a config runs: those in the folders it names, or all beside it when it names none. */
export function flowsOf(config: string): string[] {
  const home: string = dirname(config);
  const named: string[] = [...readFileSync(config, "utf8").matchAll(/testDir:\s*["'`]([^"'`$]+)["'`]/g)].map(([, folder]) => resolve(home, folder!)).filter((folder) => existsSync(folder));
  return [...new Set((named.length > 0 ? named : [home]).flatMap(flowsIn))].sort();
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

/** Whether what was typed names this file: its name, with folders before it or not, with its ending or not. */
export function isCalled(file: string, asked: string): boolean {
  const name: string = asked.replaceAll("\\", "/").replace(/^\.\//, "").replace(flowFile, "");
  return `/${file.split(sep).join("/").replace(flowFile, "")}`.endsWith(`/${name}`);
}
