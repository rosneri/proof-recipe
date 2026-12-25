import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { exampleInputs, fingerprintOf, inputsHash, playerHash } from "../src/example";
import { takePicture } from "./picture";
import { newestIn } from "../src/runs";

/**
 * Keeps examples/selftest/ (the self-test's player, as a browsable example) current.
 *
 * A recording is never byte-identical from run to run (video encoding, timestamps, trace ids), so
 * the player is rewritten only when what the self-test *proved*, or the player itself, changed. Run with nothing changed
 * and git sees nothing. `inputs.json` records which sources the example was made from; the unit
 * test fails when they moved on without `npm run example`.
 */
const root: string = fileURLToPath(new URL("../", import.meta.url));
const target = `${root}examples/selftest`;
const readJson = (path: string): unknown => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const selftest = spawnSync("npm", ["run", "selftest"], { cwd: root, stdio: "inherit" });
if (selftest.status !== 0) process.exit(selftest.status ?? 1);

const latest: string | undefined = newestIn(`${root}out`);
if (!latest) throw new Error("The selftest wrote nothing under out/.");
const run = `${root}out/${latest}`;
const fingerprint: unknown = { player: playerHash(), proofs: fingerprintOf(JSON.parse(readFileSync(`${run}/run.json`, "utf8"))) };
const inputs = { sha256: inputsHash(root, exampleInputs), covers: exampleInputs };

if (!same(fingerprint, readJson(`${target}/fingerprint.json`))) {
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  // The pictures and pages are inside the player.
  for (const name of ["index.html", "summary.md"]) {
    if (existsSync(`${run}/${name}`)) cpSync(`${run}/${name}`, `${target}/${name}`, { recursive: true });
  }
  writeFileSync(`${target}/fingerprint.json`, `${JSON.stringify(fingerprint, null, 2)}\n`);
  await takePicture();
  process.stdout.write("examples/selftest/ and the README's picture updated: the self-test now proves, or shows, something different.\n");
} else {
  process.stdout.write("examples/selftest/ left as is: the self-test proves the same as before.\n");
}
if (!same(inputs, readJson(`${target}/inputs.json`))) {
  writeFileSync(`${target}/inputs.json`, `${JSON.stringify(inputs, null, 2)}\n`);
  process.stdout.write("examples/selftest/inputs.json refreshed.\n");
}
