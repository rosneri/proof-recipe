import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { counted, headlineOf } from "../../src/result";
import type { ProvenFlow } from "../../src/types";
import { prove, type Proven } from "./prove";
import { html, startSite, type Site } from "./site";

/** What a proof comes to, for every way a check can be written and every way a run can end. */

test("a check is green only when it tested something and all of it held", async () => {
  test.setTimeout(120_000);
  const proven = await prove("what-counts", { env: { PROOF_MIN_HOLD: "1", PROOF_TAIL_HOLD: "1" } });
  const flows = proven.run?.flows ?? [];
  expect(flows.length, proven.said).toBe(41);

  for (const flow of flows) expect.soft(flow.verdict, `${flow.title}: ${flow.error}`).toBe(flow.title.split(":")[0]);
  expect(proven.status).toBe(1);
  const said = Object.fromEntries(flows.map((flow) => [flow.title.replace(/^\w+: /, ""), flow]));
  expect.soft(said["only a click"]?.errorFull).toContain("expect(page.getByText(");
  expect.soft(said["false"]?.error).toBe("“The plan is Pro” did not hold. This check was given false.");
  expect.soft(said["a value nobody compares"]?.error).toContain('given "Free"');
  expect.soft(said["a soft assertion, and the flow goes on"]?.events.map((event) => event.kind)).toEqual(["step", "fail", "check"]);
  expect.soft(said["a check without an await"]?.error).toContain('proof.check("The plan is free")');
  expect.soft(said["an element compared itself"]?.error).toContain("compared the element itself");
  // A value keeps the check's name, and is told in words.
  for (const title of ["a value that is wrong", "a value that is wrong, caught"]) {
    expect.soft(said[title]?.events.at(-1), title).toMatchObject({ kind: "fail", text: "The total is 42", why: { sentence: "Expected the value to be 42. Saw 41." } });
  }
  expect.soft(said["things in another order"]?.error).toContain("Everything expected is there, but in another order.");
  expect.soft(said["a property that is another one"]?.error).toContain('Expected the property status to be "paid". Saw "open".');
  expect.soft(said["something that never goes away"]?.error).toContain("Waited 100 ms for “#plan” to go away. It was still there.");
  expect.soft(said["nobody waits for a helper with a check"]?.error).toContain('An "await" is missing before proof.check("The order is shipped")');
  expect.soft(said["the same words about another person's page"]?.error).toContain('Saw "Hello Ada"');
  const help = said["a page the flow opened by itself"]?.events.at(-1);
  expect.soft(help).toMatchObject({ text: "Help is there", notFilmed: true });
  expect.soft(help?.valuesOnly).toBeUndefined();
  // The line to fix is the flow's own.
  expect.soft(proven.said).toMatch(/what-counts\.proof\.ts:\d+:\d+/);
});

test.describe("a run that ends in every way", () => {
  let site: Site;
  let ended: Proven;
  let of: (title: string) => ProvenFlow;

  test.beforeAll(async () => {
    test.setTimeout(120_000);
    site = await startSite((_request, response, path) => {
      if (path.startsWith("/api/plan")) {
        response.writeHead(500).end();
        return;
      }
      html(response, `<h1>Hello Ada</h1><p id="plan">Free</p>${path === "/broken" ? `<script>fetch("/api/plan?token=abc");console.error("Plan service said no");setTimeout(()=>{throw new Error("plan is undefined")})</script>` : ""}`);
    });
    ended = await prove("how-it-ends", { baseURL: site.origin, args: ["--retries", "1"] });
    of = (title) => ended.run!.flows.find((flow) => flow.title === title && !flow.triedAgain)!;
  });
  test.afterAll(() => site.close());

  test("gives each proof its result, and counts each once", () => {
    const flows = counted(ended.run!.flows);
    expect(flows.some((flow) => flow.title.startsWith("only a page")), "a test without proof is left alone").toBe(false);
    expect(of("failed: its body is written elsewhere").error).toContain("The shop could not be filled");
    const known: Record<string, string> = { "proved on the 2nd try": "proved", "skipped with a reason": "skipped", "skipped as not working yet": "skipped" };
    for (const flow of flows) expect.soft(flow.verdict, `${flow.title}: ${flow.error}`).toBe(known[flow.title] ?? flow.title.split(":")[0]);
    expect(flows).toHaveLength(16);
    expect(headlineOf(ended.run!.flows)).toBe("2 proved, 9 failed, 2 did not run, 2 skipped, 1 failed as expected");
    expect(ended.status).toBe(1);
    expect(ended.run!.otherFailures).toBe(1);
    expect(ended.said).toContain("2 proved, 9 failed, 2 did not run, 2 skipped, 1 failed as expected.");
    expect(ended.said).toContain("1 other test failed.");
  });

  test("says why, in one sentence", () => {
    expect.soft(of("skipped with a reason").error).toBe("Refunds are switched off here.");
    expect.soft(of("skipped as not working yet").error).toContain("fixme");
    expect.soft(of("unrun: the second").error).toBe("A test before it in the same group failed: failed: the first.");
    expect.soft(of("known").error).toBe("“The plan is Pro” did not hold. Expected “#plan” to say \"Pro\". Saw \"Free\".");
    expect.soft(of("failed: known, but it broke outside a check").error).toBe("It is marked as a known failure, but it broke outside a check. Could not press the button “Refund”: it did not appear in 200 ms.");
    expect.soft(of("failed: known, but it held").error).toContain("every check held");
    expect.soft(of("failed: a button that never comes").error).toBe("Could not press the button “Refund”: it did not appear in 10 s.");
    expect.soft(of("failed: something thrown").error).toBe("The order has no lines");
    expect.soft(of("failed: the page crashes").error).toMatch(/crashed/);
    expect.soft(of("failed: out of time").error).toBe("The proof ran out of time (1.5 s) while trying to click the button “Refund”.");
    expect.soft(of("failed: the worker dies").error).toMatch(/worker/i);
    for (const flow of ended.run!.flows) expect.soft(`${flow.error}${flow.errorFull}`).not.toContain("\u001b");
  });

  test("marks what broke in its step, with a picture", () => {
    for (const title of ["failed: a button that never comes", "failed: something thrown", "failed: the page crashes", "failed: out of time"]) {
      const flow = of(title);
      const last = flow.events.at(-1)!;
      expect.soft(last, title).toMatchObject({ kind: "fail", outside: true });
      expect.soft(last.shot, title).toBeTruthy();
      expect.soft(flow.failedAt, title).toBe(last.at);
    }
  });

  test("keeps the first try, and what the proof does not cover", () => {
    const again = ended.run!.flows.filter((flow) => flow.triedAgain && flow.title === "proved on the 2nd try");
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ verdict: "failed", tries: 1 });
    expect(of("proved on the 2nd try").tries).toBe(2);
    expect(of("proved").notCovered).toEqual(["Paying by card", "The email she gets"]);
  });

  test("lists what the app did wrong, without the values in its addresses", () => {
    const problems = of("failed: a button that never comes").problems ?? [];
    expect(problems.map((each) => each.kind).sort()).toEqual(["console error", "failed request", "page error"]);
    expect(problems.find((each) => each.kind === "failed request")?.text).toBe("GET /api/plan?token=…: 500");
    expect(of("proved").problems).toBeUndefined();
  });

  test("the player opens on the failure, and says the result first", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(pathToFileURL(join(ended.folder!, "index.html")).href);
    await expect(page).toHaveTitle(/^✕ failed: known, but it broke outside a check · 11 of 16 not proved/);
    const current = page.locator(".shell.current");
    await expect(current.locator("h2")).toHaveText("failed: known, but it broke outside a check");
    await expect(current.locator(".came")).toContainText("✕ Failed at");
    await expect(page.locator("#topbar")).toContainText("2 proved, 9 failed");
    // The card is over the page as it broke, and the moment is a click away.
    await expect(current.locator(".lead .still")).toBeVisible();
    await current.locator(".came .jump").click();
    await expect(current.locator(".mk.picked")).toHaveClass(/fail/);
    // Then the one that was tried twice: its first try is one click away.
    await page.locator("#topbar .all").click();
    await page.locator("dialog").getByRole("button", { name: /proved on the 2nd try/ }).first().click();
    const second = page.locator(".shell.current .proof", { has: page.locator("h2", { hasText: "proved on the 2nd try" }) });
    await expect(second.locator(".came").first()).toHaveText("✓ Proved on the 2nd try");
    await second.getByRole("button", { name: "Try 1: Failed" }).click();
    await expect(second.locator(".earlier .came")).toContainText("✕ Failed");
    expect(errors).toEqual([]);
  });

  test("summary.md says the result first, then each failure with its reason", () => {
    const text = readFileSync(join(ended.folder!, "summary.md"), "utf8");
    expect(text.startsWith("# 2 proved, 9 failed, 2 did not run, 2 skipped, 1 failed as expected\n")).toBe(true);
    expect(text.indexOf("## Not proved")).toBeLessThan(text.indexOf("## Every proof"));
    expect(text).toContain("Not covered: Paying by card; The email she gets");
  });
});

test("a run where everything was skipped proves nothing, and succeeds as in Playwright", async () => {
  const proven = await prove("all-skipped");
  expect(proven.status, proven.said).toBe(0);
  expect(proven.said).toContain("Nothing was proved, 1 skipped.");
});

test("a run that stops at the first failure lists what never started", async () => {
  const proven = await prove("stops-early", { args: ["--max-failures", "1"] });
  expect(proven.status).toBe(1);
  expect(proven.run?.flows.map((flow) => flow.verdict)).toEqual(["failed", "unrun", "unrun"]);
  expect(proven.run?.flows[1]?.error).toBe("The run stops after the first failure.");
});

test("a proof with no checks fails, and says what to write", async () => {
  const proven = await prove("only-steps");
  expect(proven.status).toBe(1);
  expect(proven.run?.flows[0]?.verdict).toBe("unchecked");
  expect(proven.said).toContain("This proof checks nothing");
});

test("each repeat of a proof is a proof of its own", async () => {
  const { run, said } = await prove("only-steps", { args: ["--repeat-each", "2"] });
  expect(new Set(run!.flows.map((flow) => flow.id)).size, said).toBe(run!.flows.length);
});
