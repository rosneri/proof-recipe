import { contentsText, isUnsafe } from "../src/contents.js";
import { lookedOver } from "../src/update.js";

/** npm run search -- <player folder or index.html>: what a player you already have carries. */
const [target] = process.argv.slice(2);

if (!target) {
  process.stderr.write("Usage: npm run search -- <player folder or index.html>\n");
  process.exitCode = 2;
} else {
  try {
    const run = lookedOver(target);
    process.stdout.write(`${contentsText(run)}\n`);
    if (isUnsafe(run)) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
