import { expect, test } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { prove } from "./prove";

/** A recorded proof survives whatever happens around it. */

test.describe.configure({ mode: "parallel" });

test("a worker that dies keeps what its proof had recorded", async () => {
  const { run, status, said, folder } = await prove("nothing-lost", { args: ["--grep", "worker"] });
  expect(run?.flows.map((flow) => [flow.title, flow.verdict]), said).toEqual([["holds, and is told", "proved"], ["its worker dies", "failed"]]);
  const died = run!.flows[1]!;
  expect(died.events.map((event) => event.text)).toEqual(["Look at it", "The heading shows"]);
  expect(died.error).toContain("Worker process exited unexpectedly");
  expect(died.clips?.[0]?.missing).toBe("The recording was cut off with the test.");
  expect(existsSync(join(folder!, died.events[1]!.shot!))).toBe(true);
  expect(existsSync(join(folder!, "parts"))).toBe(false);
  expect(status).toBe(1);
});

test("a run that is killed leaves a player with what had ended", async ({ page }) => {
  const { folder, run } = await prove("nothing-lost", { args: ["--grep", "kill"], killAt: "KILL ME NOW" });
  expect(run?.unfinished).toEqual({ done: 1, of: 2 });
  expect(run?.flows.map((flow) => [flow.title, flow.verdict])).toEqual([["first", "proved"]]);
  await page.goto(pathToFileURL(join(folder!, "index.html")).href);
  await page.locator("#exitfocus").click();
  const about = page.locator(".filenote");
  await expect(about).toContainText("This run has not finished: 1 of 2 tests had ended when this was written.");
  await expect(about).toContainText("Not searched for secrets, because the run had not finished.");
  await expect.poll(() => page.locator(".reel").evaluate((reel) => (reel as unknown as { videoWidth: number }).videoWidth)).toBeGreaterThan(0);
});

test("two runs in the same minute each keep their own", async () => {
  const out: string = mkdtempSync(join(tmpdir(), "proof-both-"));
  const [one, two] = await Promise.all([1, 2].map(() => prove("nothing-lost", { args: ["--grep", "worker holds"], out })));
  expect([one?.status, two?.status], one?.said).toEqual([0, 0]);
  const folders: string[] = readdirSync(out);
  expect(folders).toHaveLength(2);
  for (const each of folders) expect(JSON.parse(readFileSync(join(out, each, "run.json"), "utf8")).flows[0].verdict).toBe("proved");
});

test("a proof whose record is damaged doesn't cost the others", async () => {
  const { run, said } = await prove("nothing-lost", { args: ["--grep", "broken"] });
  expect(run?.flows.map((flow) => flow.verdict), said).toEqual(["proved", "failed"]);
  expect(run?.flows[1]?.error).toContain("What it recorded could not be read");
});

test("odd names and texts are handled, or refused at their line", async () => {
  const { run, said, folder } = await prove("nothing-lost", { args: ["--grep", "names"] });
  const [odd, textless, nobody] = run!.flows;
  expect(odd?.verdict, said).toBe("proved");
  expect(odd?.clips?.[0]?.file).toMatch(/-Ada-the-first\.webm$/);
  expect(readdirSync(folder!).sort()).toEqual(["index.html", "run.json", "shots", "snaps", "summary.md"]);
  expect(textless?.error).toContain('Write the text for the reader first: proof.check("What a person sees", expect(…)). It was given an object.');
  expect(said).toMatch(/nothing-lost\.proof\.ts:\d+:\d+/);
  expect(nobody?.verdict).toBe("failed");
  expect(nobody?.error).toBe('The flow never opened "grace", whom shown names. It opened "ada".');
});

test("a player to update that isn't one is said before anything is recorded", async () => {
  const empty: string = mkdtempSync(join(tmpdir(), "proof-empty-"));
  mkdirSync(join(empty, "x"));
  const { status, said, folder } = await prove("nothing-lost", { args: ["--grep", "worker holds"], reporter: `into: ${JSON.stringify(empty)}` });
  expect(status).not.toBe(0);
  expect(said).toContain("No proof player in");
  expect(folder).toBeUndefined();
});

test("listing the tests writes nothing", async () => {
  const { folder } = await prove("nothing-lost", { args: ["--list"] });
  expect(folder).toBeUndefined();
});
