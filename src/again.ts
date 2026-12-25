import type { Suite, TestCase } from "@playwright/test/reporter";
import { relative } from "node:path";

/** The command that records one proof again. */

/** Set by scripts/prove.ts: how it was called, without the flows and --grep. */
export const calledAs = "PROOF_COMMAND";

function quoted(text: string): string {
  return /^[\w./:@=-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`;
}

function pattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** What Playwright looks for a pattern in: the titles written after each other, then the tags. */
function lineOf(test: TestCase, from = 0): string {
  const titles: string[] = test.titlePath().slice(from).filter((title, at) => title !== "" || at === 0);
  return [...titles, ...(test.tags ?? []).filter((tag) => !titles.join(" ").includes(tag))].join(" ");
}

/** The shortest pattern that finds this test and no other of its file: "sum-1" is also in "sum-10". */
function onlyThis(test: TestCase): string {
  let top: Suite = test.parent;
  while (top.parent) top = top.parent;
  const place = (each: TestCase): string => each.titlePath().slice(1, 3).join("\n");
  const others: string[] = (top.allTests?.() ?? []).filter((each) => each !== test && place(each) === place(test)).map((each) => lineOf(each));
  const titles: string = test.titlePath().slice(3).filter((title) => title !== "").join(" ");
  const tries: string[] = [pattern(titles), `${pattern(lineOf(test, 3))}$`, `${pattern(lineOf(test, 2))}$`];
  return tries.find((each) => !others.some((other) => new RegExp(each, "i").test(other))) ?? tries.at(-1)!;
}

export function commandOf(test: TestCase, { file, flow, configFile }: { file: string; flow: string; configFile?: string | undefined }): string {
  const only: string = onlyThis(test);
  const grep: string = only.startsWith("-") ? `--grep=${quoted(only)}` : `--grep ${quoted(only)}`;
  const called: string | undefined = process.env[calledAs];
  if (called) {
    const [start, ...options] = called.split("\n");
    return [start, quoted(flow), ...options.map(quoted), grep].join(" ");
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
