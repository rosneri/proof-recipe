import { expect, test, type Locator, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { exportPageOf } from "../../src/export";
import type { ProvenFlow } from "../../src/types";
import { prove, type Proven } from "./prove";
import { html, startSite, type Site } from "./site";

/** Which page a check is shown over: in the data, the player and the exported video. */

let site: Site;
let proven: Proven;
let of: (title: string) => ProvenFlow;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  site = await startSite((_request, response, path) => {
    if (path === "/total") response.end("12");
    else if (path === "/clock") html(response, `<h1>Live orders</h1><p></p><script>setInterval(() => (document.querySelector("p").textContent = Date.now()), 30)</script>`);
    else if (path === "/receipt") html(response, `<h1>Receipt</h1><p id="total">12</p>`);
    else html(response, `<h1>${path === "/ada" ? "Ada" : "Grace"}</h1><p id="state">new</p><button onclick="state.textContent='saved'">Save</button><a href="/receipt" target="_blank">Receipt</a>`);
  });
  proven = await prove("whose-page", { baseURL: site.origin });
  of = (title) => proven.run!.flows.find((flow) => flow.title === title)!;
});
test.afterAll(() => site.close());

async function open(page: Page, title: string): Promise<Locator> {
  await page.goto(pathToFileURL(join(proven.folder!, "index.html")).href);
  await page.locator("#spread").click();
  return page.locator("#flows .proof", { has: page.getByRole("heading", { name: title }) });
}

test("a check is about the page it looked at, both when it looked at two", () => {
  const flow = of("each check shows its own page");
  expect(flow.verdict, proven.said).toBe("proved");
  expect(flow.clips?.map((clip) => clip.label)).toEqual(["ada", "grace", "ada, window 2"]);
  const label = (page: number | undefined): string | undefined => (page === undefined ? undefined : flow.clips?.[page]?.label);
  const checks = flow.events.filter((event) => event.kind === "check");
  expect(checks.map((check) => [check.text, label(check.page), ...(check.also ?? []).map((other) => label(other.page))])).toEqual([
    ["Ada sees it saved", "ada"],
    ["Grace sees it too", "grace"],
    ["Both have a title", "grace", "ada"],
    ["The receipt has the total", "ada, window 2"],
    // The receipt was closed, so what is left to see is the page behind it.
    ["Three is three", "ada"],
  ]);
  expect(checks.map((check) => check.valuesOnly ?? false)).toEqual([false, false, false, false, true]);
  expect(checks.map((check) => check.tested)).toEqual([['“#state” to have text "saved"'], ['“h1” to have text "Grace"'], ["“h1” to be visible"], ['“#total” to have text "12"'], ["a value to be 3"]]);
  expect(flow.visits?.map((visit) => [new URL(visit.url).pathname, visit.step])).toEqual([["/ada", -1], ["/grace", -1], ["/receipt", 1]]);
});

test("the player and the exported video show that page, and say whose it is", async ({ page }) => {
  const flow = of("each check shows its own page");
  const section = await open(page, flow.title);
  const checks = flow.events.filter((event) => event.kind === "check");
  const expected = ["ada", "grace", "grace", "ada, window 2", "ada"];
  for (const [index, label] of expected.entries()) {
    await section.locator(".mk.check").nth(index).click();
    await expect.soft(section.locator(".whose button.on"), checks[index]!.text).toHaveText(label);
  }
  await section.locator(".mk.check").nth(2).click();
  await expect(section.locator(".also")).toContainText("Also looked at: ada");
  await expect(section.locator(".list")).toContainText("Before the first step");
  await expect(section.locator(".list")).toContainText('Tested: “#state” to have text "saved"');

  // A viewer can stay on one page, and go back to following the proof.
  await section.getByRole("button", { name: "grace", exact: true }).click();
  await section.locator(".mk.check").nth(0).click();
  await expect(section.locator(".whose button.on")).toHaveText("grace");
  await section.getByRole("button", { name: "Follow the proof" }).click();
  await expect(section.locator(".whose button.on")).toHaveText("ada");

  await page.route("http://localhost/**", (route) => (route.request().url().includes("/film/") ? route.fulfill({ status: 404 }) : route.fulfill({ body: exportPageOf({ ...flow, clips: flow.clips!.map(({ file: _, ...clip }) => clip) }), contentType: "text/html" })));
  await page.goto("http://localhost/export");
  await page.evaluate(() => window.ready);
  for (const [index, label] of expected.entries()) {
    await page.evaluate((at) => window.show(at, at), checks[index]!.at + 0.01);
    await expect.soft(page.locator("#whose")).toHaveText(label);
  }
});

test("it plays through, page by page, to its end", async ({ page }) => {
  const section = await open(page, "each check shows its own page");
  const seen = await section.locator(".reel").evaluate(async (node) => {
    const reel = node as HTMLElement & { shown: number; currentTime: number; duration: number; open(): void; play(): void };
    const pages: number[] = [];
    reel.open();
    reel.addEventListener("switch", () => pages.push(reel.shown));
    reel.play();
    await new Promise((done) => reel.addEventListener("ended", done));
    return { pages, at: reel.currentTime, length: reel.duration };
  });
  expect(seen.pages).toEqual(of("each check shows its own page").cuts!.slice(1).map((cut) => cut.page));
  expect(seen.pages).toContain(2);
  expect(seen.at).toBeCloseTo(seen.length, 1);
});

test("Playwright's own page is filmed like any other", () => {
  const flow = of("a page of its own, through Playwright's own fixture");
  expect(flow.verdict).toBe("proved");
  expect(existsSync(join(proven.folder!, flow.video!)) || flow.video).toBeTruthy();
  expect(flow.clips).toHaveLength(1);
});

test("a proof without a page has its timeline, and says why there is nothing to see", async ({ page }) => {
  const flow = of("only the server is asked, so there is no page");
  expect(flow.verdict).toBe("proved");
  expect(flow.actors).toEqual([]);
  expect(flow.events.map((event) => event.at)[0]).toBe(0);
  const section = await open(page, flow.title);
  await section.locator(".mk.check").click();
  await expect(section.locator(".nofilm")).toHaveText("No page was opened, so there is nothing to see. The checks are on the timeline.");
  await expect(section.locator(".caption")).toContainText("It is twelve");
});

test("a page the flow closed keeps its recording", () => {
  const [clip] = of("a closed context keeps its film").clips!;
  expect(clip?.file).toBeTruthy();
  expect(clip?.missing).toBeUndefined();
});

test("a page that moves by itself is not mistaken for the one the flow is on", () => {
  const flow = of("nobody touches a page that moves by itself");
  expect(flow.events.map((event) => [event.kind, flow.clips![event.page!]!.label])).toEqual([["step", "ada"], ["hint", "ada"], ["snapshot", "ada"], ["check", "ada"]]);
  expect(readFileSync(join(proven.folder!, flow.events[2]!.html!), "utf8")).toContain("Ada");
});

test("a check on a page that a hook opened says that it was not filmed", () => {
  const [check] = of("its page is not filmed").events;
  expect(check).toMatchObject({ kind: "check", notFilmed: true });
  expect(check!.valuesOnly).toBeUndefined();
});
