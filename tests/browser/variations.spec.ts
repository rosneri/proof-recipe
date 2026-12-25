import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { prove } from "./prove";
import { html, startSite, type Site } from "./site";

let site: Site;
test.beforeAll(async () => {
  site = await startSite((_request, response) => html(response, `<meta name="viewport" content="width=device-width"><title>Shop</title><h1>Shop</h1><nav>Menu</nav>`));
});
test.afterAll(() => site.close());

const wide = `viewport: { width: 1280, height: 720 }, recordingSize: { width: 1280, height: 720 }`;

test("one claim runs at two screen sizes, each filmed at its own", async ({ page }) => {
  const { run, folder, status, said } = await prove("variations", {
    baseURL: site.origin,
    use: wide,
    args: ["--grep", "the menu"],
    env: { PROOF_TITLE: "The new  menu", PROOF_LINK: "https://github.com/acme/shop/pull/812?tab=files" },
  });
  expect(status, said).toBe(0);
  expect(run!.flows.map((flow) => [flow.scenario!.name, flow.verdict, flow.scenario!.params])).toEqual([["desktop", "proved", undefined], ["phone", "proved", { method: "tap" }], ["later", "skipped", undefined]]);
  expect(run!.flows[2]!.error).toContain("not built yet");
  expect(run).toMatchObject({ format: 1, title: "The new menu", link: "https://github.com/acme/shop/pull/812?tab=files" });
  expect(readFileSync(join(folder!, "summary.md"), "utf8")).toContain("**The new menu** · https://github.com/acme/shop/pull/812?tab=files");

  await page.goto(`file://${join(folder!, "index.html")}`);
  await expect(page).toHaveTitle(/The new menu/);
  const subject = page.locator(".where .subject:visible").first();
  await expect(subject).toHaveText("The new menu · acme/shop#812 ·");
  await expect(subject.locator("a")).toHaveAttribute("href", "https://github.com/acme/shop/pull/812?tab=files");
  const shapes = run!.flows.slice(0, 2).map((flow) => {
    const picture: Buffer = readFileSync(join(folder!, flow.events.at(-1)!.shot!));
    return [picture.readUInt32BE(16), picture.readUInt32BE(20)];
  });
  // An iPhone has three dots for each of its pixels.
  expect(shapes).toEqual([[1280, 720], [390 * 3, 844 * 3]]);
  const films = await page.evaluate(async () => {
    const sizes: number[][] = [];
    for (const film of document.querySelectorAll("[data-film]")) {
      const video = document.createElement("video");
      video.src = `data:video/webm;base64,${film.textContent}`;
      await new Promise((done) => (video.onloadedmetadata = done));
      sizes.push([video.videoWidth, video.videoHeight]);
    }
    return sizes;
  });
  expect(films).toEqual([[1280, 720], [390, 844]]);
});

test("each stands at the line of the flow, so that line runs it", async () => {
  const flow = "tests/browser/flows/variations.proof.ts";
  const line: number = readFileSync(flow, "utf8").split("\n").findIndex((each) => each.startsWith("variations(")) + 1;
  const { said } = await prove("variations", { baseURL: site.origin, args: ["--list", `${flow}:${line}`] });
  expect(said).toContain(`variations.proof.ts:${line}:1 › the menu`);
  expect(said).toContain("Total: 3 tests in 1 file");
});

test("an entry that can't be meant stops the flow with what was meant", async () => {
  const twins = await prove("variations", { baseURL: site.origin, env: { WRONG: "twins" } });
  expect(twins.said).toContain('Two entries of variations("the shop") are both called "Card": card and Card. Give one another title.');
  const field = await prove("variations", { baseURL: site.origin, env: { WRONG: "field" } });
  expect(field.said).toContain('The entry "card" of variations("the shop") has the field descripton. Did you mean description?');
});

test("a run's link has to be one, and its title short", async () => {
  const link = await prove("variations", { baseURL: site.origin, env: { PROOF_LINK: "javascript:alert(1)" } });
  expect([link.status, link.folder]).toEqual([2, undefined]);
  expect(link.said).toContain("A run's link is a web address");
});
