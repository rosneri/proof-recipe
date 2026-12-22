import { spawnSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The second half of the self-test: records one variation again and puts it into the player the
 * first half built, the way someone would after changing one thing. check-player then reads that
 * player. The one-proof run is removed, so the updated player stays the newest.
 */
const root: string = fileURLToPath(new URL("../", import.meta.url));
const runs = (): string[] => readdirSync(`${root}out`).sort();
const before: string[] = runs();
const target: string | undefined = before.at(-1);
if (!target) throw new Error("No player in out/: run the selftest first.");

const again = spawnSync(
  "npm",
  ["run", "prove", "--", "02-name-update", "--project", "selftest", "--grep", "padded", "--into", `out/${target}`],
  { cwd: root, stdio: "inherit" },
);
for (const name of runs().filter((each) => !before.includes(each))) rmSync(`${root}out/${name}`, { recursive: true, force: true });
process.exitCode = again.status ?? 1;
