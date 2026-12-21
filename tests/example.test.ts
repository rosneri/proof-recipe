import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { exampleInputs, inputsHash } from "../src/example";

const root: string = fileURLToPath(new URL("../", import.meta.url));

describe("the self-test example", () => {
  it("is committed", () => {
    expect(existsSync(`${root}examples/selftest/index.html`)).toBe(true);
  });

  it("was regenerated after the last change to what it shows (run `npm run example`)", () => {
    const stamp = JSON.parse(readFileSync(`${root}examples/selftest/inputs.json`, "utf8")) as { sha256: string };
    expect(stamp.sha256).toBe(inputsHash(root, exampleInputs));
  });
});
