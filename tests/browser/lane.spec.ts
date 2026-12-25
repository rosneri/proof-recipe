import { expect, test } from "@playwright/test";
import { appendFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { ProvenFlow } from "../../src/types";
import { prove } from "./prove";
import { html, send, startSite, type Site } from "./site";

/** What stands in a proof's server lane, and under which step. */

let site: Site;
let log: string;

test.beforeEach(async () => {
  log = join(mkdtempSync(join(tmpdir(), "proof-lane-")), "log.jsonl");
  writeFileSync(log, "");
  // The server's clock is a minute ahead.
  const row = (name: string, traceparent: unknown): void => {
    const traceId: string | undefined = String(traceparent ?? "").split("-")[1];
    appendFileSync(log, `${JSON.stringify({ at: new Date(Date.now() + 60_000).toISOString(), name, ...(traceId && { traceId }) })}\n`);
  };
  site = await startSite((request, response, path) => {
    response.setHeader("date", new Date(Date.now() + 60_000).toUTCString());
    if (path === "/api/save") {
      row(`save for ${new URL(request.headers.referer!).searchParams.get("who")}`, request.headers.traceparent);
      row("nightly job", undefined);
      return send(response, "application/json", '{"state":"saved"}');
    }
    if (path === "/api/weather") return send(response, "application/json", '{"sky":"rain"}');
    if (path.startsWith("/?")) row(`open for ${path.split("=")[1]}`, request.headers.traceparent);
    html(response, `<p id="state">new</p><button onclick="fetch('/api/save').then((r)=>r.json()).then((r)=>state.textContent=r.state)">Save</button><button onclick="fetch('/api/weather').then((r)=>r.json()).then((r)=>state.textContent=r.sky)">Weather</button>`);
  });
});
test.afterEach(() => site.close());

function trail(source: string): string {
  const path: string = join(mkdtempSync(join(tmpdir(), "proof-trail-")), "trail.mjs");
  writeFileSync(path, source);
  return `trail: ${JSON.stringify(path)}`;
}

test("each proof has its own rows, in their step and at their moment, and says what is not certain", async ({ page }) => {
  const reporter = trail(`import { readFileSync } from "node:fs";
export const readTrail = async () => readFileSync(${JSON.stringify(log)}, "utf8").trim().split("\\n").map((line) => JSON.parse(line));`);
  const { run, said, folder } = await prove("lane", { baseURL: site.origin, reporter, args: ["--workers", "3", "--grep", "saves"] });
  expect(run?.flows.map((flow) => flow.verdict), said).toEqual(["proved", "proved"]);
  for (const flow of run!.flows as ProvenFlow[]) {
    const [who] = flow.actors!;
    const certain = flow.trail.filter((row) => row.matched !== "time");
    expect(certain.map((row) => [row.name, row.step, row.matched])).toEqual([
      [`open for ${who}`, -1, "trace"],
      [`save for ${who}`, 0, "trace"],
      ["answered by the flow, not the app: /api/weather", 1, undefined],
    ]);
    expect(certain[2]?.standIn).toBe(true);
    // The other proof's job is as near in time as this one's own, so neither is claimed.
    expect(flow.trail.filter((row) => row.matched === "time").map((row) => row.name)).toEqual(["nightly job", "nightly job"]);
    const saved = (Date.parse(certain[1]!.at) - flow.zeroAt!) / 1000;
    const [step, check] = flow.events.filter((event) => event.text === "Save" || event.text === "It is saved");
    // The Date header has whole seconds, so a shifted time is right to about half of one.
    expect(saved).toBeGreaterThan(step!.at - 0.8);
    expect(saved).toBeLessThan(check!.at + 0.8);
  }
  await page.goto(pathToFileURL(join(folder!, "index.html")).href);
  await page.locator("#spread").click();
  const section = page.locator("#flows .proof").first();
  await section.getByText("may belong to another proof (matched by time only)").first().click();
  await expect(section.locator(".list")).toContainText("nightly job");
});

test("made-up rows and a source that fails are said", async () => {
  const [made, broken, missing, unread] = await Promise.all([
    prove("lane", { baseURL: site.origin, args: ["--grep", "ada saves"], reporter: trail(`export const standIn = true; export const readTrail = async ({ traceIds }) => traceIds.map((traceId) => ({ at: new Date().toISOString(), name: "made up", traceId }));`) }),
    prove("lane", { baseURL: site.origin, args: ["--grep", "ada saves"], reporter: trail(`export const readTrail = async () => { throw new Error("the log is locked"); };`) }),
    prove("lane", { baseURL: site.origin, args: ["--grep", "ada saves"], reporter: `trail: "nowhere/trail.mjs"` }),
    prove("lane", { baseURL: site.origin, args: ["--grep", "ada saves"], reporter: trail(`throw new Error("no key for the log");`) }),
  ]);
  expect([missing, unread].map((each) => [each!.status, each!.folder])).toEqual([[2, undefined], [2, undefined]]);
  expect(unread!.said).toMatch(/The trail module .* does not load: no key for the log/);
  expect(made!.run?.flows[0]?.trailStandIn).toBe(true);
  expect(broken!.run?.flows[0]).toMatchObject({ verdict: "proved", trailRead: false, trailFailed: "The server lane could not be read: the log is locked" });
  expect(missing!.said).toContain("There is no trail module at nowhere/trail.mjs.");
});

test("a page whose clock stands still is not waited on", async () => {
  const { run, said } = await prove("lane", { baseURL: site.origin, args: ["--grep", "stopped clock"] });
  expect(run?.flows[0]?.verdict, said).toBe("proved");
});
