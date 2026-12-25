import type { Suite, TestCase } from "@playwright/test/reporter";
import { dirname, relative } from "node:path";

/** The command that records one proof again. */

/** Set by the command: how it was called, without the flows and --grep. */
export const calledAs = "PROOF_COMMAND";

function quoted(text: string): string {
  return /^[\w./:@=-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`;
}

function pattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whether only some tests of a file may have been read, so that others with a name like it are not known. */
function isFiltered(called: string[]): boolean {
  return called.some((each) => /^(-g|--grep|--grep-invert|--last-failed|--only-changed|--shard)/.test(each) || /\.[cm]?[jt]sx?:\d+(:\d+)?$/.test(each));
}

/** What Playwright looks for a pattern in: the titles written after each other, then the tags. */
function lineOf(test: TestCase, from = 0): string {
  const titles: string[] = test.titlePath().slice(from).filter((title, at) => title !== "" || at === 0);
  return [...titles, ...(test.tags ?? []).filter((tag) => !titles.join(" ").includes(tag))].join(" ");
}

function topOf(test: TestCase): Suite {
  let top: Suite = test.parent;
  while (top.parent) top = top.parent;
  return top;
}

/** The shortest pattern that finds this test and no other of its file: "sum-1" is also in "sum-10". */
function onlyThis(test: TestCase): string {
  const top: Suite = topOf(test);
  const place = (each: TestCase): string => each.titlePath().slice(1, 3).join("\n");
  const others: string[] = (top.allTests?.() ?? []).filter((each) => each !== test && place(each) === place(test)).map((each) => lineOf(each));
  const titles: string = test.titlePath().slice(3).filter((title) => title !== "").join(" ");
  const whole = `${pattern(lineOf(test, 2))}$`;
  if (isFiltered(process.argv)) return whole;
  const tries: string[] = [pattern(titles), `${pattern(lineOf(test, 3))}$`, whole];
  // Playwright takes capitals and small letters for the same, unless the pattern stands between slashes.
  return tries.find((each) => !others.some((other) => new RegExp(each, "i").test(other))) ?? `/${whole}/`;
}

export interface Around {
  file: string;
  flow: string;
  configFile?: string | undefined;
  /** Every project of the config. */
  projects?: { name: string; testDir: string }[];
}

export function commandOf(test: TestCase, { file, flow, configFile, projects = [] }: Around): string {
  const only: string = onlyThis(test);
  const grep: string = only.startsWith("-") ? `--grep=${quoted(only)}` : `--grep ${quoted(only)}`;
  const called: string | undefined = process.env[calledAs];
  if (called) {
    const name: string = test.parent.project()?.name ?? "";
    const isShared: boolean = projects.filter(({ testDir }) => !relative(testDir, file).startsWith("..")).length > 1;
    const [start, ...typed] = called.split("\n");
    const options: string[] = isShared && name !== "" ? ["--project", name, ...typed] : typed;
    // A flow in a folder of its project is called by its path there, or from the config when projects have folders of their own.
    const from: string | undefined = new Set(projects.map(({ testDir }) => testDir)).size > 1 && configFile ? dirname(configFile) : test.parent.project()?.testDir;
    const inside: string = from === undefined ? "" : relative(from, file).replaceAll("\\", "/").replace(/\.proof\.[cm]?[jt]sx?$/, "");
    return [start, quoted(inside === "" || inside.startsWith("..") ? flow : inside), ...options.map(quoted), grep].join(" ");
  }
  const config: string = configFile ? relative(process.cwd(), configFile) : "";
  const project: string = test.parent.project()?.name ?? "";
  return [
    "npx playwright test",
    quoted(pattern(relative(process.cwd(), file)).replaceAll("\\.", ".")),
    ...(config === "" || /^playwright\.config\.[cm]?[jt]s$/.test(config) ? [] : [`--config ${quoted(config)}`]),
    ...(project === "" ? [] : [`--project ${quoted(project)}`]),
    grep,
  ].join(" ");
}
