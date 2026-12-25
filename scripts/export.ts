import { chromium } from "@playwright/test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { exportRun } from "../src/export.js";
import type { ProofRun } from "../src/types.js";

/** The newest run folder under out/ that has a run.json. */
function latest(root: string): string | undefined {
  if (!existsSync(root)) return undefined;
  return readdirSync(root)
    .map((name) => join(root, name))
    .filter((path) => existsSync(join(path, "run.json")))
    // An export writes into the folder it exports, so when a folder was last written to says nothing.
    .map((path) => ({ path, at: (JSON.parse(readFileSync(join(path, "run.json"), "utf8")) as ProofRun).startedAt }))
    .sort((a, b) => b.at.localeCompare(a.at))[0]?.path;
}

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      flow: { type: "string" },
      failed: { type: "boolean", default: false },
      "no-panel": { type: "boolean", default: false },
      "no-hold": { type: "boolean", default: false },
      "no-slow": { type: "boolean", default: false },
      size: { type: "string", default: "1920x1080" },
      fps: { type: "string", default: "25" },
    },
  });
  const folder: string | undefined = positionals[0] ? resolve(positionals[0]) : latest(resolve(process.env.PROOF_OUT ?? "out"));
  if (!folder || !existsSync(join(folder, "run.json"))) {
    process.stderr.write("Give a run folder with a run.json, e.g. npm run export -- out/20260103-0905-staging\n");
    return 2;
  }
  const size = /^(\d+)x(\d+)$/.exec(values.size ?? "");
  if (!size || Number(size[1]) % 2 || Number(size[2]) % 2) {
    process.stderr.write("--size takes an even WIDTHxHEIGHT, e.g. 1920x1080\n");
    return 2;
  }
  const fps = Number(values.fps);
  if (!(fps >= 1 && fps <= 60)) {
    process.stderr.write("--fps takes a number from 1 to 60, e.g. 25\n");
    return 2;
  }
  const run = JSON.parse(readFileSync(join(folder, "run.json"), "utf8")) as ProofRun;
  const executablePath: string | undefined = process.env.PROOF_CHROMIUM;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  try {
    const written = await exportRun(browser, folder, run, {
      only: values.flow,
      failed: values.failed,
      panel: !values["no-panel"],
      hold: !values["no-hold"] && !values["no-slow"],
      width: Number(size[1]),
      height: Number(size[2]),
      fps,
      log: (line) => process.stdout.write(`${line}\n`),
    });
    if (written.length === 0) {
      process.stderr.write("No flow was exported.\n");
      return 1;
    }
    return 0;
  } finally {
    await browser.close();
  }
}

process.exitCode = await main();
