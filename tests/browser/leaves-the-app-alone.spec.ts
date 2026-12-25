import { expect, test } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { prove } from "./prove";
import { html, startSite, type Site } from "./site";

/** The same promises as in capture.spec and tag.spec, through a whole recorded proof. */

let site: Site;

test.beforeEach(async () => {
  let signedIn = true;
  site = await startSite((_request, response, path) => {
    if (path === "/logout") signedIn = false;
    html(response, signedIn ? `<h1>Hello Ada</h1><p id="plan">Free</p><a href="/logout">Sign out</a>` : "<h1>Signed out</h1>");
  });
});
test.afterEach(() => site.close());

test("saving the page at a failing check opens nothing, and requests are not tagged without a trail", async () => {
  const proven = await prove("keeps-her-session", { baseURL: site.origin });
  expect(proven.status, proven.said).toBe(0);
  expect(site.asked.map((each) => each.path)).toEqual(["/", "/"]);
  expect(site.asked.some((each) => each.headers.traceparent)).toBe(false);
  const snaps: string[] = readdirSync(join(proven.folder!, "snaps"));
  expect(snaps).toHaveLength(2);
  for (const name of snaps) expect(readFileSync(join(proven.folder!, "snaps", name), "utf8")).not.toContain(site.origin);
});

test("with a trail set up, each step's requests carry its own trace", async () => {
  const proven = await prove("keeps-her-session", { baseURL: site.origin, env: { PROOF_TRAIL: "examples/trail-fake.ts" } });
  expect(proven.status, proven.said).toBe(0);
  // The last request is the reporter asking the server for its clock.
  const traces = site.asked.slice(0, 2).map((each) => String(each.headers.traceparent).split("-")[1]);
  expect(traces).not.toContain("undefined");
  expect(new Set(traces).size).toBe(2);
  expect(proven.run?.flows[0]?.trailRead).toBe(true);
});
