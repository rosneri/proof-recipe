import { expect, test } from "@playwright/test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prove, type Proven } from "./prove";
import { html, startSite, type Site } from "./site";

let site: Site;
test.beforeAll(async () => {
  site = await startSite((_request, response) => html(response, "<title>Shop</title><h1>Shop</h1>"));
});
test.afterAll(() => site.close());

/** What stopped it, and that nothing came of it. */
function stopped({ status, folder, said }: Proven): string {
  expect(status, said).toBe(2);
  expect(folder).toBeUndefined();
  expect(said).not.toMatch(/\n\s+at |Mistake/);
  return said;
}

test("what is set wrong stops the run before it records, in one sentence", async () => {
  const baseURL: string = site.origin;
  const runs = await Promise.all([
    prove("mistakes", { baseURL, reporter: "inlin: false" }),
    prove("mistakes", { baseURL, use: `htmlMoments: "check"` }),
    prove("mistakes", { baseURL, use: `recordingsize: { width: 1280, height: 720 }` }),
    prove("mistakes", { baseURL, env: { PROOF_VIDEO: "ja" } }),
    prove("mistakes", { baseURL, reporter: `app: "/nowhere"` }),
    prove("mistakes", { baseURL, env: { PROOF_ASKED: "https://staging.example.com" } }),
  ]);
  const said: string[] = runs.map(stopped);
  expect(said[0]).toContain("The reporter has no option inlin. Did you mean inline?");
  expect(said[1]).toContain('htmlMoments is "fails", "checks", "all" or false, not "check". Did you mean "checks"?');
  expect(said[2]).toContain("There is no setting recordingsize. Did you mean recordingSize?");
  expect(said[3]).toContain('PROOF_VIDEO is 1 or 0, not "ja".');
  expect(said[4]).toContain("There is no folder at /nowhere");
  expect(said[5]).toContain(`has the address ${baseURL}, not https://staging.example.com. Let it read the one you give`);
});

test("a severity or a person misspelt in a flow fails there, and says what was meant", async () => {
  const { status, run } = await prove("mistakes", { baseURL: site.origin, env: { MISSPELL: "1" }, use: `signedIn: { member: "nowhere.json" }` });
  expect(status).toBe(1);
  const errors = Object.fromEntries(run!.flows.map((flow) => [flow.title, flow.error]));
  expect(errors["a severity"]).toContain(`A check's severity is "critical", "major" or "minor", not "high".`);
  expect(errors["a person"]).toContain('Nobody in signedIn is called "memebr". Did you mean "member"?');
  expect(errors["an actor"]).toContain('Nobody in this proof is called "visiotr". Did you mean "visitor"?');
});

test("without a browser nothing is called a failed proof", async () => {
  const outcome: string = join(mkdtempSync(join(tmpdir(), "outcome-")), "outcome.json");
  writeFileSync(outcome, "{}");
  const { folder, said } = await prove("mistakes", { baseURL: site.origin, env: { PROOF_CHROMIUM: "/nowhere/chrome", PROOF_OUTCOME: outcome } });
  expect(folder).toBeUndefined();
  expect(said).toContain("There is no browser at /nowhere/chrome, which PROOF_CHROMIUM names. Nothing was recorded.");
  expect(JSON.parse(readFileSync(outcome, "utf8"))).toEqual({ noBrowser: true });
});

test("proof.snapshot saves the page also when no other moment is", async () => {
  const { run } = await prove("mistakes", { baseURL: site.origin, use: "htmlMoments: false", args: ["--grep", "fine"] });
  expect(run!.flows[0]!.events.map(({ kind, html }) => [kind, html !== undefined])).toEqual([["step", false], ["snapshot", true], ["check", false]]);
});
