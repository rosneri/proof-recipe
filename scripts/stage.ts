import { chmodSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

/** Puts exactly what is published into a folder: `tsx scripts/stage.ts <folder>`, after a build. */
const [target] = process.argv.slice(2);
if (!target) throw new Error("Usage: tsx scripts/stage.ts <folder>");
const folder: string = resolve(target);
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
for (const each of ["dist", "README.md", "CHANGELOG.md", "LICENSE"]) cpSync(each, `${folder}/${each}`, { recursive: true });
const { scripts: _, devDependencies: __, private: ___, ...pkg } = JSON.parse(readFileSync("package.json", "utf8")) as Record<string, unknown>;
writeFileSync(`${folder}/package.json`, `${JSON.stringify(pkg, null, 2)}\n`);
chmodSync(`${folder}/dist/cli.js`, 0o755);
