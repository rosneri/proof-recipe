import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agoText } from "../src/cli/clean.js";
import { main } from "../src/cli/main.js";
import { outsIn } from "../src/cli/runs.js";
import { exits } from "../src/mistake.js";

let said: string;
let out: string;

beforeEach(() => {
  said = "";
  const write = (text: unknown): boolean => ((said += String(text)), true);
  vi.spyOn(process.stdout, "write").mockImplementation(write);
  vi.spyOn(process.stderr, "write").mockImplementation(write);
  out = mkdtempSync(join(tmpdir(), "runs-"));
  vi.stubEnv("PROOF_OUT", out);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function run(name: string, daysAgo: number, more: object = {}): void {
  mkdirSync(join(out, name, "shots"), { recursive: true });
  const startedAt: string = new Date(Date.now() - daysAgo * 86_400_000 - 1000).toISOString();
  writeFileSync(join(out, name, "run.json"), JSON.stringify({ against: "local", baseUrl: "", commit: "1", startedAt, flows: [{ flow: name, title: `${name} works`, project: "web", verdict: "proved", extraVideos: [], events: [], trail: [], trailRead: false }], ...more }));
  writeFileSync(join(out, name, "shots", "a.png"), Buffer.alloc(200_000));
}
const left = (): string[] => readdirSync(out).sort();

describe("proof-recipe runs", () => {
  it("lists them, the newest first, with what each came to", async () => {
    run("old", 3);
    run("new", 0, { title: "Checkout" });
    mkdirSync(join(out, "not-a-run"));
    expect(await main(["runs"])).toBe(0);
    expect(said.split("\n").slice(1, 3).map((line) => line.trim().split(/ {2,}/))).toEqual([
      ["✓", "new", "just now", "0.2 MB", "1 proved", "Checkout"],
      ["✓", "old", "3 days ago", "0.2 MB", "1 proved", "old works"],
    ]);
  });

  it("says so when there are none", async () => {
    expect(await main(["runs"])).toBe(0);
    expect(said).toContain("There are no runs in");
  });

  it("says how long ago in words", () => {
    const at = "2026-01-10T12:00:00.000Z";
    expect([20, 60, 3_600, 90_000, 864_000].map((seconds) => agoText(at, Date.parse(at) + seconds * 1000))).toEqual(["just now", "1 minute ago", "1 hour ago", "1 day ago", "10 days ago"]);
  });
});

describe("proof-recipe clean", () => {
  it("shows what would go, and removes it only when told to", async () => {
    for (let n = 1; n <= 12; n += 1) run(`run-${String(n).padStart(2, "0")}`, n);
    mkdirSync(join(out, "run-12.replaced"));
    expect(await main(["clean"])).toBe(0);
    expect(said).toContain("Would remove 2 runs, 0.4 MB");
    expect(said).toContain("proof-recipe clean --yes");
    expect(left()).toHaveLength(13);
    expect(await main(["clean", "--yes"])).toBe(0);
    expect(left()).toEqual(Array.from({ length: 10 }, (_, n) => `run-${String(n + 1).padStart(2, "0")}`));
  });

  it("goes by age, by number, or by name", async () => {
    for (const [name, days] of [["a", 1], ["b", 10], ["c", 40], ["d", 50]] as const) run(name, days);
    await main(["clean", "--older-than", "30", "--keep", "3", "--yes"]);
    expect(left()).toEqual(["a", "b", "c"]);
    await main(["clean", "--older-than", "30", "--yes"]);
    expect(left()).toEqual(["a", "b"]);
    await main(["clean", join(out, "a"), "--yes"]);
    expect(left()).toEqual(["b"]);
  });

  it("leaves a run that may still be going, and what is not a run", async () => {
    run("going", 0, { unfinished: { done: 1, of: 3 } });
    run("cut-off", 2, { unfinished: { done: 1, of: 3 } });
    writeFileSync(join(out, "notes.txt"), "mine");
    mkdirSync(join(out, "other"));
    writeFileSync(join(out, "other", "run.json"), `{"km":5}`);
    await main(["clean", "--keep", "0", "--yes"]);
    expect(left()).toEqual(["going", "notes.txt", "other"]);
  });

  it("never removes one that is going, not even by its name", async () => {
    run("dead", 3);
    writeFileSync(join(out, "dead", ".running"), String(process.pid));
    utimesSync(join(out, "dead", ".running"), new Date(0), new Date(0));
    run("going", 3, { unfinished: { done: 1, of: 3 } });
    writeFileSync(join(out, "going", ".running"), String(process.pid));
    expect(await main(["clean", "going", "--yes"])).toBe(exits.mistake);
    expect(said).toContain("going is still going.");
    await main(["clean", "--keep", "0", "--yes"]);
    expect(left()).toEqual(["going"]);
  });

  it("takes a path as that folder, and not as another of its name", async () => {
    run("a", 1);
    const elsewhere = mkdtempSync(join(tmpdir(), "copies-"));
    cpSync(join(out, "a"), join(elsewhere, "a"), { recursive: true });
    expect(await main(["clean", join(elsewhere, "a"), "--yes"])).toBe(exits.mistake);
    expect(await main(["clean", "/no/such/a", "--yes"])).toBe(exits.mistake);
    expect(said).toContain("is not one of the runs in");
    expect([left(), readdirSync(elsewhere)]).toEqual([["a"], ["a"]]);
  });

  it("goes where the config says that runs go", async () => {
    run("a", 1);
    const home = mkdtempSync(join(tmpdir(), "home-"));
    writeFileSync(join(home, "proof.config.ts"), `export default { reporter: [["proof-recipe/reporter", { title: "x", out: ${JSON.stringify(out)} }]] };`);
    vi.stubEnv("PROOF_OUT", "");
    expect(await main(["runs", "--config", home])).toBe(0);
    expect(said).toContain("1 run in");
  });

  it("reads only what the config really says", () => {
    const entry = (options: string): string => `reporter: [["list"], ["proof-recipe/reporter", ${options}]]`;
    expect(outsIn(entry(`{ title: "x", out: "../evidence" }`))).toEqual(["../evidence"]);
    expect(outsIn(entry(`{ trail: { a: { out: "no" } }, "out": 'yes', }`))).toEqual(["yes"]);
    expect(outsIn(`// ${entry(`{ out: "../old" }`)}\n/* ${entry(`{ out: "../old" }`)} */ use: { baseURL: "http://localhost:3000" }, testMatch: /.*\\/x\\.ts/,\n${entry("{}")}`)).toEqual([]);
    expect(outsIn(entry(`{ out: process.env.OUT ?? "here" }`))).toEqual([undefined]);
    expect(outsIn(entry(`{ out }`))).toEqual([undefined]);
    expect(outsIn(entry("{ out: `${home}/x` }"))).toEqual([undefined]);
  });

  it("refuses what it doesn't understand, and removes nothing then", async () => {
    run("a", 1);
    for (const typed of [["nothing"], ["--keep", "few"], ["--older-than", "-1"], ["a", "--keep", "1"]]) expect(await main(["clean", ...typed, "--yes"]), typed.join(" ")).toBe(exits.mistake);
    expect(existsSync(join(out, "a"))).toBe(true);
  });
});
