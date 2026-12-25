import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../src/cli/main.js";
import { exits } from "../src/mistake.js";
import { pageOf, readPlayer } from "../src/player.js";
import { commentOf, plain } from "../src/pull-request.js";
import type { ProofRun, ProvenFlow } from "../src/types.js";
import { runIn } from "../src/update.js";

const example: string = fileURLToPath(new URL("../examples/selftest/index.html", import.meta.url));
const run: ProofRun = runIn(example);

let said: string;
let home: string;
let player: string;

beforeEach(() => {
  said = "";
  const write = (text: unknown): boolean => ((said += String(text)), true);
  vi.spyOn(process.stdout, "write").mockImplementation(write);
  vi.spyOn(process.stderr, "write").mockImplementation(write);
  vi.stubEnv("GITHUB_ACTIONS", "");
  home = mkdtempSync(join(tmpdir(), "pull-request-"));
  player = join(home, "run");
  mkdirSync(player);
  cpSync(example, join(player, "index.html"));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** Changes what the player says of its proofs. */
function changed(change: (flow: ProvenFlow) => ProvenFlow): void {
  const data = readPlayer(readFileSync(example, "utf8"));
  writeFileSync(join(player, "index.html"), pageOf({ ...data, run: { ...data.run, flows: data.run.flows.map(change) } }));
}

/** A gh of the test's own, which writes down what it is asked. `answers` is a shell `case` on its arguments. */
function gh(answers: string): () => string[] {
  const bin = join(home, "bin");
  mkdirSync(bin, { recursive: true });
  const log = join(home, "asked");
  writeFileSync(join(bin, "gh"), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\nfor each in "$@"; do case "$each" in */.posting.md) cp "$each" '${home}/body.md';; body=*) printf '%s' "\${each#body=}" > '${home}/body.md';; esac; done\ncase "$*" in\n${answers}\nesac\n`);
  chmodSync(join(bin, "gh"), 0o755);
  vi.stubEnv("PATH", `${bin}:${process.env.PATH}`);
  return () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []);
}

/** What `pr` makes, with a clip that no browser had to make. */
async function made(): Promise<void> {
  expect(await main(["pr", player, "--clips", "0", "--flow", "grace sees"]), said).toBe(0);
  const folder = join(player, "pull-request");
  writeFileSync(join(folder, "a.mp4"), "clip");
  writeFileSync(join(folder, "a.png"), "picture");
  writeFileSync(join(folder, "made.json"), JSON.stringify({ ...JSON.parse(readFileSync(join(folder, "made.json"), "utf8")), clips: [{ file: "a.mp4", picture: "a.png" }] }));
  writeFileSync(join(folder, "comment.md"), `### 1 proved\n\n![](./a.mp4)\n\n- ✓ It holds\n`);
  said = "";
}

const at = "https://github.com/acme/shop/pull/12#issuecomment-1";

describe("the summary for a pull request", () => {
  it("has the result, the checks, what isn't covered and where the player is", () => {
    const flow = run.flows.find((each) => each.title.startsWith("grace sees"))!;
    const text = commentOf(run, [{ flow: { ...flow, notCovered: ["Paying by invoice"] }, clip: "a.mp4" }], { player: "https://proofs.example/1" });
    expect(text).toMatch(/^### 1 proved\n/);
    // GitHub makes a player of it only when it stands by itself.
    expect(text).toContain("\n\n![](./a.mp4)\n\n");
    for (const event of flow.events.filter((each) => each.kind === "check")) expect(text).toContain(`- ✓ ${plain(event.text)}`);
    expect(text).toContain("**Not covered:** Paying by invoice");
    expect(text).toContain("The full player, with every step: https://proofs.example/1");
    expect(text).toMatch(/Recorded in a real browser: .*commit/);
  });

  it("says first what went wrong and why, and folds what else held", () => {
    const [first, second] = run.flows.filter((each) => each.verdict === "proved") as [ProvenFlow, ProvenFlow];
    const failed: ProvenFlow = { ...second, verdict: "failed", error: "The total is wrong", failedAt: 3, events: [{ kind: "check", text: "It opens", at: 1 }, { kind: "fail", text: "The total is right", at: 3, why: { sentence: "Expected 12, and saw 13." } }] } as ProvenFlow;
    const text = commentOf(run, [{ flow: failed }, { flow: first }], { player: "x" });
    expect(text).toContain("### 1 proved, 1 failed");
    expect(text).toContain("- ✕ The total is right: Expected 12, and saw 13.");
    expect(text.indexOf(plain(failed.title))).toBeLessThan(text.indexOf("<details>"));
    expect(text.indexOf(plain(first.title))).toBeGreaterThan(text.indexOf("<summary>1 more proof: 1 proved</summary>"));
  });

  it("says when the run was cut off, or something else in it failed", () => {
    const [good] = run.flows.filter((each) => each.verdict === "proved") as [ProvenFlow];
    const all = { ...run, unfinished: { done: 2, of: 4 }, otherFailures: 1, flows: [good, { ...good, title: "Other", verdict: "failed" as const }] };
    const text = commentOf(all, [{ flow: good }], { player: "here" });
    expect(text).toContain("**This run did not finish: 2 of 4 tests had ended.**");
    expect(text).toContain("**Not all of this run is here. In the player is one more proof: 1 failed.**");
    expect(text).toContain("**1 other test failed in the same run.**");
  });

  it("calls nobody and formats nothing that is in a proof's own words", () => {
    expect(plain("Ask @dana about #12: *now* <b>")).toBe("Ask @\u200bdana about #\u200b12: \\*now\\* \\<b\\>");
  });
});

describe("proof-recipe pr", () => {
  it("says what the player carries before anything is made, and sends nothing", async () => {
    const asked = gh("*) exit 1 ;;");
    expect(await main(["pr", player, "--clips", "0"])).toBe(0);
    expect(said.indexOf("What the file carries")).toBeLessThan(said.indexOf("Summary:"));
    expect(said).toContain("Nothing is sent yet.");
    expect(readFileSync(join(player, "pull-request", "comment.md"), "utf8")).toContain("one file, `run/index.html`");
    expect(asked()).toEqual([]);
  });

  it("refuses a player that is not safe to send, unless someone says why it may be", async () => {
    changed((flow) => ({ ...flow, found: [{ name: "password", where: ["a title"] }] }));
    expect(await main(["pr", player, "--clips", "0"])).toBe(exits.unsafe);
    expect(said).toContain("not safe to send, and neither is anything made from it");
    expect(existsSync(join(player, "pull-request"))).toBe(false);
    expect(await main(["pr", player, "--clips", "0", "--although-unsafe"])).toBe(exits.mistake);
    expect(await main(["pr", player, "--clips", "0", "--although-unsafe", "A password of a test account"])).toBe(0);
    expect(readFileSync(join(player, "pull-request", "comment.md"), "utf8")).toContain("Sent all the same: A password of a test account");
  });

  it("refuses a run that was cut off, which nobody searched", async () => {
    const data = readPlayer(readFileSync(example, "utf8"));
    writeFileSync(join(player, "index.html"), pageOf({ ...data, run: { ...data.run, unfinished: { done: 1, of: 2 }, flows: data.run.flows.map(({ searched: _, ...flow }) => flow) } }));
    expect(await main(["pr", player, "--clips", "0"])).toBe(exits.unsafe);
    expect(said).toContain("because it was cut off");
    expect(existsSync(join(player, "pull-request"))).toBe(false);
  });

  it("refuses proofs from before anyone looked for secrets in the same way", async () => {
    changed(({ carries: _, searched: __, ...flow }) => flow);
    expect(await main(["pr", player, "--clips", "0"])).toBe(exits.unsafe);
    expect(said).toContain("made before 1.0.0, so nobody knows who was signed in");
    expect(await main(["pr", player, "--clips", "0", "--although-unsafe", "I watched it"])).toBe(0);
  });

  it("says where the player is: at an address, or in the run of a workflow", async () => {
    const comment = (): string => readFileSync(join(player, "pull-request", "comment.md"), "utf8");
    await main(["pr", player, "--clips", "0", "--player-at", "https://proofs.example/checkout"]);
    expect(comment()).toContain("with every step: https://proofs.example/checkout");
    expect(await main(["pr", player, "--clips", "0", "--player-at", "javascript:alert(1)"])).toBe(exits.mistake);
    for (const [name, value] of Object.entries({ GITHUB_ACTIONS: "true", GITHUB_SERVER_URL: "https://github.com", GITHUB_REPOSITORY: "acme/shop", GITHUB_RUN_ID: "77" })) vi.stubEnv(name, value);
    await main(["pr", player, "--clips", "0"]);
    expect(comment()).toContain("[this run](https://github.com/acme/shop/actions/runs/77)");
  });
});

describe("the folder for a pull request", () => {
  const make = () => main(["pr", player, "--clips", "0", "--flow", "grace sees"]);
  const folder = () => join(player, "pull-request");

  it("is never taken from somebody else's files", async () => {
    mkdirSync(folder());
    writeFileSync(join(folder(), "notes.txt"), "mine");
    expect(await make()).toBe(exits.mistake);
    expect(said).toContain("there is something else in it");
    expect(readFileSync(join(folder(), "notes.txt"), "utf8")).toBe("mine");
  });

  it("takes no name from its list that leads out of it", async () => {
    await made();
    writeFileSync(join(home, "diary.md"), "mine");
    const list = join(folder(), "made.json");
    const said_ = JSON.parse(readFileSync(list, "utf8")) as object;
    for (const file of ["../../diary.md", "..", 3]) {
      writeFileSync(list, JSON.stringify({ ...said_, clips: [{ file, picture: "a.png" }] }));
      expect([await main(["post", "12", player]), await make()]).toEqual([exits.mistake, exits.mistake]);
    }
    writeFileSync(list, "{");
    expect(await main(["post", "12", player])).toBe(exits.mistake);
    expect(existsSync(join(home, "diary.md"))).toBe(true);
  });

  it("keeps a summary that somebody changed, and what was put beside it", async () => {
    await make();
    writeFileSync(join(folder(), "comment.md"), "my words");
    writeFileSync(join(folder(), "notes.txt"), "mine");
    expect(await make()).toBe(0);
    expect(said).toContain("comment-yours.md");
    expect(readFileSync(join(folder(), "comment-yours.md"), "utf8")).toBe("my words");
    expect(readFileSync(join(folder(), "comment.md"), "utf8")).toMatch(/^### 1 proved/);
    expect(existsSync(join(folder(), "notes.txt"))).toBe(true);
  });
});

describe("proof-recipe post", () => {
  it("says so when it is there already, or when gh is not signed in", async () => {
    await made();
    gh(`*issues/12/comments*) echo '${at}';;\n--version*) echo 'gh version 2.40.0';;`);
    expect(await main(["post", "12", player])).toBe(0);
    expect(await main(["post", "12", player])).toBe(exits.mistake);
    expect(said).toContain(`This is on the pull request already: ${at}`);
    gh(`*) echo 'To get started with GitHub CLI, please run:  gh auth login' >&2; exit 4;;`);
    expect(await main(["post", "13", player])).toBe(exits.mistake);
    expect(said).toContain("is not signed in");
  });

  it("attaches the clips with gh, and says where the comment is", async () => {
    await made();
    const asked = gh(`--version) echo "gh version 2.99.0 (2026-09-01)" ;;\n"pr comment"*) echo ${at} ;;`);
    expect(await main(["post", "12", player]), said).toBe(0);
    expect(said).toBe(`Posted: ${at}\n`);
    expect(asked()[1]).toMatch(/^pr comment 12 --body-file .*\.posting\.md --attach .*\/a\.mp4$/);
    expect(await main(["post", "https://github.com/acme/shop/pull/13", player])).toBe(0);
    expect(asked().at(-1)).toContain("--repo acme/shop");
  });

  it("finds the pull request of this branch", async () => {
    await made();
    const asked = gh(`--version) echo "gh version 3.1.0" ;;\n"api repos/{owner}/{repo}/pulls?state=open&head={owner}:{branch}"*) echo 7 ;;\n"pr comment"*) echo ${at} ;;`);
    expect(await main(["post", player]), said).toBe(0);
    expect(asked().at(-1)).toMatch(/^pr comment 7 /);
  });

  it("posts a picture where GitHub takes no clip, and says to drag the clip in", async () => {
    await made();
    gh(`--version) echo "gh version 2.99.0" ;;\n*a.mp4) echo "video is too large" >&2; exit 1 ;;\n*a.png) echo ${at} ;;`);
    expect(await main(["post", "12", player])).toBe(0);
    expect(said).toContain(`Posted with a picture in place of each clip: ${at}`);
    expect(said).toContain("video is too large");
    expect(said).toMatch(/drag in: .*a\.mp4/);
    expect(readFileSync(join(home, "body.md"), "utf8")).toContain("![](./a.png)");
  });

  it("posts the summary alone where nothing can be attached, once", async () => {
    await made();
    const asked = gh(`--version) echo "gh version 2.89.0 (2026-03-26)" ;;\n"api repos/{owner}/{repo}/issues/12/comments"*) echo ${at} ;;`);
    expect(await main(["post", "#12", player])).toBe(0);
    expect(said).toContain(`Posted without the clips: ${at}`);
    expect(said).toContain("gh version 2.89.0 can't attach files, and 2.99 can");
    expect(readFileSync(join(home, "body.md"), "utf8")).toContain("*The clip `a.mp4` is not attached.*");
    expect(asked().filter((line) => /^(--version|api|pr) ?/.test(line))).toHaveLength(2);
  });

  it("doesn't post twice when gh wrote the comment and then failed", async () => {
    await made();
    const asked = gh(`--version) echo "gh version 2.99.0" ;;\n"pr comment"*) echo ${at}; echo "one file failed" >&2; exit 1 ;;`);
    expect(await main(["post", "12", player])).toBe(0);
    expect(said).toContain("GitHub did not take every clip: one file failed");
    expect(asked()).toHaveLength(2);
  });

  it("posts nothing that isn't of the player as it is now", async () => {
    expect(await main(["post", "12", player])).toBe(exits.mistake);
    expect(said).toContain("Nothing is made for a pull request from this player yet: proof-recipe pr");
    await made();
    const asked = gh("*) exit 1 ;;");
    changed((flow) => ({ ...flow, title: `${flow.title}!` }));
    expect(await main(["post", "12", player])).toBe(exits.mistake);
    expect(said).toContain("The player has changed since the clips were made");
    expect(asked()).toEqual([]);
  });
});
