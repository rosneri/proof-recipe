import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ProofRun } from "../src/types.js";

/**
 * Installs the staged package in an empty folder, the way someone who uses it does, and makes one
 * proof with it: `tsx scripts/try-package.ts <staged folder>`. Nothing is published without it.
 */
const [staged] = process.argv.slice(2);
if (!staged) throw new Error("Usage: tsx scripts/try-package.ts <staged folder>");
const work: string = mkdtempSync(join(tmpdir(), "proof-package-"));

function run(command: string, args: string[], cwd: string = work): void {
  const { status } = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (status !== 0) throw new Error(`${command} ${args.join(" ")} ended with ${status}.`);
}

// The version whose browser is installed here.
const { version } = JSON.parse(readFileSync("node_modules/@playwright/test/package.json", "utf8")) as { version: string };
run("npm", ["pack", "--silent", "--pack-destination", work], resolve(staged));
const packed: string | undefined = readdirSync(work).find((name) => name.endsWith(".tgz"));
if (!packed) throw new Error("npm pack wrote nothing.");
writeFileSync(join(work, "package.json"), JSON.stringify({ name: "someone-elses-proofs", private: true, type: "module" }));
run("npm", ["install", "--no-audit", "--no-fund", "--silent", `./${packed}`, `@playwright/test@${version}`]);

writeFileSync(
  join(work, "hello.proof.ts"),
  `import { expect, test } from "proof-recipe";
test("the page says hello", async ({ page, proof }) => {
  await proof.step("Open the page");
  await page.goto("data:text/html,<h1>Hello</h1>");
  await proof.check("It says hello", expect(page.locator("h1")).toHaveText("Hello"));
});
`,
);
writeFileSync(
  join(work, "playwright.config.ts"),
  `export default {
  testMatch: /\\.proof\\.ts$/,
  reporter: [["list"], ["proof-recipe/reporter"]],
  use: { launchOptions: process.env.PROOF_CHROMIUM ? { executablePath: process.env.PROOF_CHROMIUM } : {} },
};
`,
);
run("npx", ["playwright", "test"]);

const [folder] = readdirSync(join(work, "out"));
const made = JSON.parse(readFileSync(join(work, "out", folder ?? "", "run.json"), "utf8")) as ProofRun;
const [flow] = made.flows;
if (flow?.verdict !== "proved" || !flow.clips?.some((clip) => clip.file)) throw new Error(`The package made no filmed, proved proof: ${JSON.stringify(flow)}`);
if (!readFileSync(join(work, "out", folder ?? "", "index.html"), "utf8").includes('"base64":"')) throw new Error("The player has no recording in it.");
process.stdout.write(`The packed ${packed} made a proof in an empty folder.\n`);
