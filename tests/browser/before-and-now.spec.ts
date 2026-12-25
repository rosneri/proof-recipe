import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { prove, type Proven } from "./prove";
import { html, startSite, type Site } from "./site";

/** A proof recorded on two versions of an app: the one before beside the one now. */

let site: Site;
let before: Proven;
let now: Proven;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  let works = false;
  site = await startSite((_request, response, path) => {
    if (path.startsWith("/greet")) html(response, `<p></p><script>document.querySelector("p").textContent = new URLSearchParams(location.search).get("word")</script>`);
    else if (path === "/codes") html(response, `<h1>Codes</h1><b id="code">XK2-7781-QQ94</b>`);
    else html(response, `<h1>Profile</h1><b id="who">Ada</b><p id="said"></p><button onclick="said.textContent='Saved'; ${works ? "who.textContent='Ada L.'" : ""}">Save</button>`);
  });
  before = await prove("before-and-now", { baseURL: site.origin, reporter: `commit: "1111111",` });
  works = true;
  now = await prove("before-and-now", { baseURL: site.origin, reporter: `commit: "2222222", before: ${JSON.stringify(before.folder)},`, env: { APP: "new" } });
});
test.afterAll(() => site.close());

async function open(page: Page): Promise<void> {
  await page.goto(`${pathToFileURL(join(now.folder!, "index.html")).href}#a-member-changes-their-name`);
}

test("the run says what is different, and what is before doesn't count", () => {
  expect([before.status, now.status], now.said).toEqual([1, 0]);
  expect(now.said).toContain("4 proved.");
  const [, compared] = now.said.split("Compared with ");
  expect(compared).toContain(["  a member changes their name", "    Failed before, proved now", "    holds now: The header has the new name", "    new: The page is there", "    new, or not reached before: The name is still there", "    gone: It says it is saved"].join("\n"));
  expect(compared).toContain("the same checks came out the same");
  expect(compared).toContain("something that was not there before: no recording there to compare with");
  const flows = now.run!.flows;
  expect(flows.map((flow) => [flow.title, flow.before ?? false, flow.recorded?.commit])).toEqual([
    ["a member changes their name", false, undefined],
    ["a member changes their name", true, "1111111"],
    ["a guest is greeted › morning", false, undefined],
    ["a guest is greeted › morning", true, "1111111"],
    ["a guest is greeted › evening", false, undefined],
    ["a guest is greeted › evening", true, "1111111"],
    ["something that was not there before", false, undefined],
  ]);
});

test("the player shows both, side by side and each by itself", async ({ page }) => {
  await open(page);
  await expect(page.locator("#topbar .all")).toContainText("4 proved");
  const proof = page.locator("#flows .shell.current > .proof");
  await expect(proof.locator(".changed-said")).toHaveText("Failed before, proved now");
  await proof.getByRole("button", { name: "Compare" }).click();
  const table = proof.getByRole("table", { name: "Before and now side by side" });
  await expect(table.locator(".names .cell")).toContainText(["1111111", "2222222"]);
  const steps = table.locator(".steps");
  await expect(steps).toHaveCount(4);
  // What was checked before the first step, and what the one before surely went past.
  await expect(steps.nth(0).locator(".cell").last().locator(".said")).toHaveText([/The page is there.*new$/]);
  await expect(steps.nth(2).locator(".cell").first().locator(".said")).toHaveText([/It says it is saved.*gone/, /The header has the new name/]);
  await expect(steps.nth(2).locator(".cell").last().locator(".said")).toHaveText([/The header has the new name.*failed before/]);
  await expect(steps.nth(3).locator(".cell").first()).toHaveText("Not reached before, or no such step");
  for (const image of await table.locator("img").all()) await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(100);
  // Neither recording is the one that Space would play.
  await page.keyboard.press(" ");
  await expect(page.locator("#toast")).toHaveText("Pick a recording to play it");

  // A check leads to its moment in the recording it is of.
  await steps.nth(2).locator(".cell").first().getByRole("button", { name: "The header has the new name" }).click();
  await expect(proof.getByRole("button", { name: "Failed Before" })).toHaveAttribute("aria-pressed", "true");
  const old = proof.locator(".proof.variation");
  await expect(old.locator(".came")).toContainText("Failed");
  await expect(old.locator(".said-now")).toContainText("The header has the new name");
  await proof.getByRole("button", { name: "Now" }).click();
  await expect(old).toBeHidden();
});

test("what a new mask hides is looked for in the recording from before", async () => {
  const bare = await prove("mask-added", { baseURL: site.origin });
  const masked = await prove("mask-added", { baseURL: site.origin, reporter: `before: ${JSON.stringify(bare.folder)},`, env: { MASKED: "1" } });
  expect(bare.said).not.toContain("Not safe to send");
  expect(masked.said).toContain("The recordings from before are as they were made. What is masked now may show there: recovery code.");
  expect(masked.said).toContain("Not safe to send");
  expect(masked.said).toContain("recovery code is in “a member sees their codes” as it was before");
  expect(masked.said).toContain("leave the comparison out");
  expect(masked.status).toBe(1);
});

test("variations each keep their own, and a link opens the one before", async ({ page }) => {
  await page.goto(`${pathToFileURL(join(now.folder!, "index.html")).href}#a-guest-is-greeted/evening/before`);
  const tab = page.locator(".claim [role=tabpanel]:not([hidden])");
  await expect(tab.locator(".changed-said")).toHaveText("Proved before and now");
  await expect(tab.getByRole("button", { name: "Proved Before" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("tab", { name: "Compare all" }).click();
  await expect(page.getByRole("table", { name: "The variations side by side" }).locator(".names .cell")).toHaveCount(2);
});
