import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { madeWith } from "../src/made";
import pkg from "../package.json";
import { localPort, versionOf, versionText } from "../src/version";

describe("which version was proved", () => {
  let folder: string;
  let commit: string;
  let app: ChildProcess;
  let port: string;

  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), "proof-app-"));
    const git = (...args: string[]): string =>
      execFileSync("git", ["-C", folder, "-c", "user.name=t", "-c", "user.email=t@example.test", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8" }).trim();
    git("init", "-q");
    writeFileSync(join(folder, "app.mjs"), `import { createServer } from "node:http";
const server = createServer((_, response) => response.end("ok")).listen(0, "127.0.0.1", () => console.log(server.address().port));`);
    git("add", ".");
    git("commit", "-qm", "app");
    commit = git("rev-parse", "--short", "HEAD");
    app = spawn(process.execPath, ["app.mjs"], { cwd: folder });
    port = await new Promise((resolve) => app.stdout!.once("data", (text: Buffer) => resolve(text.toString().trim())));
  });
  afterAll(() => app.kill());

  it("of the tool is the one in package.json", () => expect(madeWith).toBe(pkg.version));

  it("is what it was told, and says so", () => {
    expect(versionText(versionOf({ baseUrl: "https://shop.test", commit: "v2.1" }))).toBe("commit v2.1 (as given when it was recorded)");
  });

  it.runIf(process.platform === "linux" || process.platform === "darwin")("is the commit of the folder the app runs in, with its open changes", () => {
    expect(versionOf({ baseUrl: `http://localhost:${port}` })).toEqual({ commit, commitNote: "from the folder the app ran in on this computer", folder: realpathSync(folder) });
    // A new proof is not a change of the app.
    mkdirSync(join(folder, "e2e/proof"), { recursive: true });
    writeFileSync(join(folder, "e2e/proof/first.proof.ts"), "");
    expect(versionOf({ baseUrl: `http://localhost:${port}` }).commitNote).toContain("not committed yet");
    expect(versionOf({ baseUrl: `http://localhost:${port}`, proofs: join(folder, "e2e/proof") }).commitNote).not.toContain("not committed yet");
    writeFileSync(join(folder, "app.mjs"), "changed");
    expect(versionOf({ baseUrl: `http://127.0.0.1:${port}` }).commitNote).toBe("from the folder the app ran in on this computer, which had changes not committed yet");
    expect(versionOf({ baseUrl: "https://shop.test", appFolder: folder }).commit).toBe(commit);
  });

  it.runIf(process.platform === "linux" || process.platform === "darwin")("says when the app was started before that commit", async () => {
    await new Promise((done) => setTimeout(done, 2_500));
    const commit = (...what: string[]): void => void execFileSync("git", ["-C", folder, "-c", "user.name=t", "-c", "user.email=t@example.test", "-c", "commit.gpgsign=false", "commit", ...what]);
    execFileSync("git", ["-C", folder, "add", "e2e"]);
    commit("-qm", "a proof", "--", "e2e");
    expect(versionOf({ baseUrl: `http://localhost:${port}`, proofs: join(folder, "e2e/proof") }).commitNote).not.toContain("was started before");
    commit("-qam", "next");
    expect(versionOf({ baseUrl: `http://localhost:${port}` }).commitNote).toBe("from the folder the app ran in on this computer. The app was started before this commit was there, so it may still run an earlier one");
    execFileSync("git", ["-C", folder, "reset", "-q", "HEAD~2"]);
  });

  it("counts a new file as an open change, and asks the app's own repo from inside a git hook", () => {
    const git = (...args: string[]): string => execFileSync("git", ["-C", folder, ...args], { encoding: "utf8" });
    git("checkout", "-q", "app.mjs");
    rmSync(join(folder, "e2e"), { recursive: true });
    expect(versionOf({ baseUrl: "https://shop.test", appFolder: folder }).commitNote).not.toContain("not committed yet");
    writeFileSync(join(folder, "new.mjs"), "new");
    expect(versionOf({ baseUrl: "https://shop.test", appFolder: folder }).commitNote).toContain("not committed yet");
    rmSync(join(folder, "new.mjs"));
    // Git reads this when it is loaded, as a hook would have it.
    const script = `import("${new URL("../src/version.ts", import.meta.url).href}").then(({ versionOf }) => console.log(versionOf({ baseUrl: "https://shop.test", appFolder: ${JSON.stringify(folder)} }).commit))`;
    const said: string = execFileSync("npx", ["tsx", "-e", script], { encoding: "utf8", env: { ...process.env, GIT_DIR: join(process.cwd(), ".git") } });
    expect(said.trim()).toBe(commit);
  });

  it("is not known when nobody says, and never this tool's own commit", () => {
    expect(versionOf({ baseUrl: "https://shop.test" })).toEqual({ commit: "not known" });
    expect(versionOf({ baseUrl: "http://localhost:1" })).toEqual({ commit: "not known" });
    expect(versionOf({ baseUrl: "" })).toEqual({ commit: "not known" });
  });

  it("looks on this machine only for an address of this machine", () => {
    expect([localPort("http://localhost:3000"), localPort("http://[::1]:80"), localPort("https://app.localhost"), localPort("http://localhost.evil.test")]).toEqual([3000, 80, 443, undefined]);
  });
});
