import { spawn } from "node:child_process";
import { faults } from "./faults.js";

/** Plants each fault in the newest self-test player and expects `check-features` to notice. */
async function noticed(fault: string): Promise<string[]> {
  const child = spawn("npx", ["tsx", "scripts/check-features.ts"], { env: { ...process.env, PROOF_FAULT: fault } });
  let said = "";
  child.stdout.on("data", (chunk: Buffer) => (said += chunk.toString()));
  child.stderr.on("data", (chunk: Buffer) => (said += chunk.toString()));
  const status: number | null = await new Promise((done) => child.on("close", done));
  const failed: string[] = said.split("\n").filter((line) => line.startsWith("FAIL"));
  // A fault that no longer fits its page was never planted.
  if (said.includes("bring scripts/faults.ts up to date")) return [];
  return status === 0 ? [] : failed.length > 0 ? failed : [`it stopped: ${said.trim().split("\n").at(-1)}`];
}

const sound: string[] = await noticed("");
if (sound.length > 0) {
  process.stderr.write(`The checks fail without any fault, so they can't tell one: ${sound.join("; ")}\n`);
  process.exit(1);
}

const missed: string[] = [];
const waiting = [...faults];
await Promise.all(
  [1, 2, 3].map(async () => {
    for (let fault = waiting.shift(); fault; fault = waiting.shift()) {
      const found: string[] = await noticed(fault.name);
      if (found.length === 0) missed.push(fault.name);
      process.stdout.write(`${found.length > 0 ? "caught" : "MISSED"} ${fault.name}${found[0] ? `: ${found[0].replace(/^FAIL /, "")}` : ""}\n`);
    }
  }),
);
process.stdout.write(`${faults.length - missed.length} of ${faults.length} planted faults caught.\n`);
if (missed.length > 0) process.exitCode = 1;
