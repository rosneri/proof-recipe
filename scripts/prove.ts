import { mkdtempSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "../src/cli/main.js";

/** `proof-recipe prove` in a clone. The self-test's app starts with each flow, at a port that is free. */

const root: string = fileURLToPath(new URL("..", import.meta.url));

function freePort(wanted: number): Promise<number> {
  return new Promise((done, fail) => {
    const server = createServer();
    server.once("error", (error) => (wanted === 0 ? fail(error) : freePort(0).then(done, fail)));
    server.listen(wanted, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => done(typeof address === "object" && address ? address.port : 0));
    });
  });
}

const typed: string[] = process.argv.slice(2);
const isSelftest: boolean = typed.some((each, index) => (each === "selftest" && typed[index - 1] === "--project") || each === "--project=selftest");
if (isSelftest) {
  if (!typed.some((each) => each.startsWith("--base-url"))) process.env.PROOF_BASE_URL = `http://127.0.0.1:${await freePort(4178)}`;
  process.env.PROOF_TITLE ??= "Harbor: signing in, and changing your name";
  process.env.PROOF_LINK ??= "https://github.com/rosneri/proof-recipe/tree/main/flows/selftest";
  process.env.PROOF_THEME ??= join(root, "flows/selftest/harbor.css");
  process.env.PROOF_TRAIL ??= join(root, "flows/selftest/harbor-trail.ts");
  process.env.HARBOR_LOG = join(mkdtempSync(join(tmpdir(), "harbor-")), "log.jsonl");
}
process.exitCode = await main(["prove", ...typed], { startsItself: isSelftest, called: "npm run prove --", usual: "web" });
