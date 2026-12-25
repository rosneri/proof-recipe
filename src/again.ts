import type { TestCase } from "@playwright/test/reporter";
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

export function commandOf(test: TestCase, { file, flow, configFile }: { file: string; flow: string; configFile?: string | undefined }): string {
  // Playwright looks for the pattern in the titles written after each other.
  const titles: string = test.titlePath().slice(3).filter((title) => title !== "").join(" ");
  const grep = `--grep ${quoted(pattern(titles))}`;
  const called: string | undefined = process.env[calledAs];
  if (called) {
    const [start, ...options] = called.split("\n");
    return [start, quoted(flow), ...options.map(quoted), grep].join(" ");
  }
  const config: string = configFile ? relative(process.cwd(), configFile) : "";
  const project: string = test.parent.project()?.name ?? "";
  return [
    "npx playwright test",
    quoted(relative(process.cwd(), file)),
    ...(config === "" || /^playwright\.config\.[cm]?[jt]s$/.test(config) ? [] : [`--config ${quoted(config)}`]),
    ...(project === "" ? [] : [`--project ${quoted(project)}`]),
    grep,
  ].join(" ");
}
