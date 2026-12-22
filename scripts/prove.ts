import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root: string = fileURLToPath(new URL("..", import.meta.url));
const flows: string = `${root}flows`;

/** Named deployments you can prove against. Add yours (never put secrets here). */
const deployments: Record<string, string> = {
  local: process.env.PROOF_BASE_URL ?? `http://localhost:${process.env.PORT ?? "3000"}`,
  staging: process.env.PROOF_STAGING_URL ?? "",
};

function file(flow: string): string {
  return `${flow.replace(/\.proof\.ts$/, "")}.proof.ts`;
}

function folderOf(flow: string): string | undefined {
  return readdirSync(flows).find((folder) => existsSync(`${flows}/${folder}/${file(flow)}`));
}

async function answers(url: string): Promise<boolean> {
  try {
    return (await fetch(url, { redirect: "manual" })).status < 500;
  } catch {
    return false;
  }
}

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      project: { type: "string" },
      against: { type: "string", default: "local" },
      "base-url": { type: "string" },
      grep: { type: "string" },
      into: { type: "string" },
    },
  });

  const folders = new Set(positionals.map(folderOf));
  const [only] = [...folders];
  const project: string = values.project ?? (folders.size === 1 && only ? only : "web");
  const against: string = values.against ?? "local";
  const baseUrl: string | undefined = values["base-url"] ?? deployments[against];

  if (!baseUrl) {
    process.stderr.write(`No address for "${against}": pass --base-url or add it to deployments.\n`);
    return 2;
  }
  const into: string | undefined = values.into === undefined ? undefined : resolve(values.into);
  if (into !== undefined && !existsSync(into)) {
    process.stderr.write(`No player to update at ${into}.\n`);
    return 2;
  }
  if (project !== "selftest" && !(await answers(baseUrl))) {
    process.stderr.write(`${baseUrl} does not answer. Start the app, then run again.\n`);
    return 2;
  }

  const run = spawnSync(
    "npx",
    ["playwright", "test", "--config", "proof.config.ts", `--project=${project}`, ...positionals.map(file), ...(values.grep ? ["--grep", values.grep] : [])],
    {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        PROOF_AGAINST: against,
        PROOF_BASE_URL: baseUrl,
        ...(into !== undefined && { PROOF_INTO: into }),
        // The selftest has no server, so it reads the stand-in trail to fill the server lane.
        ...(project === "selftest" && { PROOF_TRAIL: process.env.PROOF_TRAIL ?? `${root}examples/trail-fake.ts` }),
      },
    },
  );
  return run.status ?? 1;
}

process.exitCode = await main();
