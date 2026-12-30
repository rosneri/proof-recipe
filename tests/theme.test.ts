import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pageOf, playerDataOf, readPlayer } from "../src/player";
import { themeOf } from "../src/theme";
import type { ProofRun } from "../src/types";

const folder: string = mkdtempSync(join(tmpdir(), "theme-"));
const write = (name: string, content: string): string => {
  writeFileSync(join(folder, name), content);
  return join(folder, name);
};

describe("a theme", () => {
  it("takes what it names inside", () => {
    write("a.woff2", "font");
    expect(themeOf(write("ok.css", "@font-face{src:url('a.woff2')}"))).toBe('@font-face{src:url("data:font/woff2;base64,Zm9udA==")}');
  });

  it("stops at a file that is not there, and at what would close its style", () => {
    expect(() => themeOf(write("gone.css", "a{background:url(no.png)}"))).toThrow("no.png");
    expect(() => themeOf(write("out.css", "</style><script>"))).toThrow("<");
    expect(() => themeOf(join(folder, "none.css"))).toThrow("no theme");
  });

  it("stays with the player", () => {
    const run = { format: 1, startedAt: "2026-01-01T00:00:00Z", against: "local", commit: "x", flows: [] } as unknown as ProofRun;
    const page: string = pageOf({ ...playerDataOf(run), theme: ":root{--bg:red}" });
    expect(readPlayer(page).theme).toBe(":root{--bg:red}");
    expect(readPlayer(pageOf(playerDataOf(run))).theme).toBeUndefined();
  });
});
