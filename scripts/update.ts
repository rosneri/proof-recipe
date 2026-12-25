import { parseArgs } from "node:util";
import { describeUpdate, updateProofs } from "../src/update.js";

/** npm run update -- <player folder> [<run folder>] [--remove <proof>]… */
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { remove: { type: "string", multiple: true } },
});
const [target, from] = positionals;

if (!target) {
  process.stderr.write("Usage: npm run update -- <player folder> [<run folder>] [--remove <proof>]\n");
  process.exitCode = 2;
} else {
  try {
    const update = updateProofs(target, { ...(from !== undefined && { from }), ...(values.remove && { remove: values.remove }) });
    process.stdout.write(describeUpdate(update));
    if (update.unsafe) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
