import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it, vi } from "vitest";
import { faults, planted } from "../scripts/faults";
import { exportPageOf } from "../src/export";
import { pageOf, readPlayer } from "../src/player";

const data = readPlayer(readFileSync(fileURLToPath(new URL("../examples/selftest/index.html", import.meta.url)), "utf8"));
const pages = { player: pageOf(data), export: exportPageOf(data.run.flows[0]!) };

afterEach(() => vi.unstubAllEnvs());

it.each(faults)("the planted fault still fits: $name", ({ name, where }) => {
  vi.stubEnv("PROOF_FAULT", name);
  expect(planted(pages[where], where)).not.toBe(pages[where]);
});
