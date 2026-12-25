import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ProofRun } from "../src/types.js";

/**
 * Installs the staged package in new repos, the way someone who uses it does, sets proofs up there and
 * makes one: `tsx scripts/try-package.ts <staged folder>`. Nothing is published without it.
 */
const [staged] = process.argv.slice(2);
if (!staged) throw new Error("Usage: tsx scripts/try-package.ts <staged folder>");
const work: string = mkdtempSync(join(tmpdir(), "proof-package-"));

function run(cwd: string, wanted: number, command: string, ...args: string[]): void {
  const { status } = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (status !== wanted) throw new Error(`${command} ${args.join(" ")} ended with ${status}, not ${wanted}.`);
}

function port(): Promise<number> {
  return new Promise((done) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port: free } = server.address() as { port: number };
      server.close(() => done(free));
    });
  });
}

// The version whose browser is installed here.
const { version } = JSON.parse(readFileSync("node_modules/@playwright/test/package.json", "utf8")) as { version: string };
run(resolve(staged), 0, "npm", "pack", "--silent", "--pack-destination", work);
const packed: string | undefined = readdirSync(work).find((name) => name.endsWith(".tgz"));
if (!packed) throw new Error("npm pack wrote nothing.");

const free: number = await port();
const app = spawn(process.execPath, ["-e", `require("node:http").createServer((_, to) => to.setHeader("content-type", "text/html").end("<title>Hello</title><h1>Hello</h1>")).listen(${free}, "127.0.0.1")`], { stdio: "inherit" });
try {
  for (const type of ["module", "commonjs"]) {
    const repo: string = join(work, type);
    mkdirSync(repo);
    writeFileSync(join(repo, "package.json"), JSON.stringify({ name: "someone-elses-app", private: true, type }));
    run(repo, 0, "npm", "install", "--no-audit", "--no-fund", "--silent", `../${packed}`, `@playwright/test@${version}`);
    run(repo, 0, "npx", "proof-recipe", "init", "--url", `http://127.0.0.1:${free}`);
    run(repo, 0, "npm", "run", "prove");
    run(repo, 2, "npx", "proof-recipe", "prove", "frist");

    const out: string = join(repo, "proof", "out");
    const [folder = ""] = readdirSync(out);
    const [flow] = (JSON.parse(readFileSync(join(out, folder, "run.json"), "utf8")) as ProofRun).flows;
    if (flow?.verdict !== "proved" || !flow.clips?.some((clip) => clip.file)) throw new Error(`The package made no filmed, proved proof: ${JSON.stringify(flow)}`);
    if (!readFileSync(join(out, folder, "index.html"), "utf8").includes('data-film="')) throw new Error("The player has no recording in it.");
    const made: string[] = readdirSync(repo).sort();
    if (made.join() !== "node_modules,package-lock.json,package.json,proof") throw new Error(`Something was left in the repo: ${made.join(", ")}`);
  }
} finally {
  app.kill();
}
process.stdout.write(`The packed ${packed} was set up and made a proof in two new repos.\n`);
