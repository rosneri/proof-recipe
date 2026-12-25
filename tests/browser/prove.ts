import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ProofRun } from "../../src/types";

const root: string = fileURLToPath(new URL("../../", import.meta.url));

export interface Proven {
  status: number;
  /** Everything it printed. */
  said: string;
  /** The run folder, or undefined when it wrote none. */
  folder?: string;
  run?: ProofRun;
}

export interface ProveOptions {
  baseURL?: string;
  env?: Record<string, string>;
  /** Added to the reporter's options, as source text. */
  reporter?: string;
  args?: string[];
  /** Added to the config's `use`, as source text. */
  use?: string;
  /** Kills the whole run, as a crash would, once it has printed this. */
  killAt?: string;
  /** Where run folders go, to share one between runs. */
  out?: string;
}

/** Records one of tests/browser/flows the way a person would, and reads what it wrote. */
export async function prove(flow: string, options: ProveOptions = {}): Promise<Proven> {
  const work: string = mkdtempSync(join(tmpdir(), "proof-test-"));
  const out: string = options.out ?? join(work, "out");
  const config: string = join(root, "test-results", `config-${work.split("-").at(-1)}.ts`);
  writeFileSync(
    config,
    `export default {
  testDir: ${JSON.stringify(join(root, "tests/browser/flows"))},
  testMatch: /${flow}\\.proof\\.ts$/,
  outputDir: ${JSON.stringify(join(work, "results"))},
  workers: 1,
  timeout: 20_000,
  reporter: [["line"], [${JSON.stringify(join(root, "src/reporter.ts"))}, { out: ${JSON.stringify(out)}, ${options.reporter ?? ""} }]],
  use: { baseURL: ${JSON.stringify(options.baseURL)}, launchOptions: process.env.PROOF_CHROMIUM ? { executablePath: process.env.PROOF_CHROMIUM } : {}, ${options.use ?? ""} },
};
`,
  );
  const env: NodeJS.ProcessEnv = { ...process.env, PROOF_MIN_HOLD: "50", PROOF_TAIL_HOLD: "50", ...options.env };
  // This runs inside a Playwright worker, whose own settings are not for the run it starts.
  for (const name of Object.keys(env)) if (/^(PLAYWRIGHT_|PW_|TEST_|PROOF_HAS_|PROOF_PARTS|PROOF_KEY)/.test(name) && !/BROWSERS_PATH/.test(name)) delete env[name];
  const child = spawn("npx", ["playwright", "test", "--config", config, ...(options.args ?? [])], { cwd: root, env, detached: options.killAt !== undefined });
  let said = "";
  child.stdout.on("data", (chunk: Buffer) => {
    said += chunk.toString();
    if (options.killAt && said.includes(options.killAt)) {
      try {
        process.kill(-child.pid!, "SIGKILL");
      } catch {
        // It has ended already.
      }
    }
  });
  child.stderr.on("data", (chunk: Buffer) => (said += chunk.toString()));
  const status: number = await new Promise((resolve) => child.on("close", (code) => resolve(code ?? 1)));
  let folder: string | undefined;
  if (options.out) return { status, said };
  try {
    const name: string | undefined = readdirSync(out).sort().at(-1);
    folder = name && join(out, name);
  } catch {
    folder = undefined;
  }
  const run = folder ? (JSON.parse(readFileSync(join(folder, "run.json"), "utf8")) as ProofRun) : undefined;
  return { status, said, ...(folder && { folder }), ...(run && { run }) };
}
