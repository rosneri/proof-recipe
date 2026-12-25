import { spawnSync } from "node:child_process";
import { cpSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { newestIn } from "../src/runs";

/**
 * The second half of the self-test: records one variation again and puts it into a copy of the
 * player the first half built, the way someone would after changing one thing. check-player then
 * reads both. The one-proof run is removed, so the self-test's own player stays the newest.
 */
const root: string = fileURLToPath(new URL("../", import.meta.url));
const runs = (): string[] => readdirSync(`${root}out`).sort();
const before: string[] = runs();
const latest: string | undefined = newestIn(`${root}out`);
if (!latest) throw new Error("No player in out/: run the selftest first.");

const target = "test-results/updated-player";
for (const old of [target, `${target}.replaced`]) rmSync(`${root}${old}`, { recursive: true, force: true });
cpSync(`${root}out/${latest}`, `${root}${target}`, { recursive: true });

const again = spawnSync(
  "npm",
  ["run", "prove", "--", "02-name-update", "--project", "selftest", "--grep", "padded", "--into", target],
  { cwd: root, stdio: "inherit" },
);
for (const name of runs().filter((each) => !before.includes(each))) rmSync(`${root}out/${name}`, { recursive: true, force: true });
process.exitCode = again.status ?? 1;
