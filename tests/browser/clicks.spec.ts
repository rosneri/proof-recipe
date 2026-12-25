import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { canShowClicks, clicksNote } from "../../src/clicks";
import { readPlayer } from "../../src/player";
import type { ProvenFlow } from "../../src/types";
import { prove, type Proven } from "./prove";
import { html, startSite, type Site } from "./site";

/** Where a click lands shows in the recording, and nowhere else. */

let site: Site;
test.beforeAll(async () => {
  site = await startSite((_request, response, path) =>
    html(response, path === "/next" ? "<h1>Next</h1>" : `<body style="margin:60px"><button onclick="document.querySelector('[role=status]').textContent='saved'">Save</button><p><label>Name <input style="color:#000"></label></p><p role="status">new</p><a href="/next" style="color:#000">Next</a>`),
  );
});
test.afterAll(() => site.close());

/** How many of its points are violet, in a picture or in the most violet of a recording's frames. */
function violetIn(page: Page, kind: "img" | "video", base64: string): Promise<number> {
  const data = `data:${kind === "img" ? "image/png" : "video/webm"};base64,${base64}`;
  return page.evaluate(async ([tag, source]) => {
    const shown = document.createElement(tag as "img" | "video");
    const ready = new Promise((done) => shown.addEventListener(tag === "img" ? "load" : "loadeddata", done, { once: true }));
    shown.src = source!;
    await ready;
    const width: number = shown instanceof HTMLVideoElement ? shown.videoWidth : shown.naturalWidth;
    const height: number = shown instanceof HTMLVideoElement ? shown.videoHeight : shown.naturalHeight;
    const drawing = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d", { willReadFrequently: true })!;
    const count = (): number => {
      drawing.drawImage(shown, 0, 0);
      const { data: points } = drawing.getImageData(0, 0, width, height);
      let found = 0;
      for (let at = 0; at < points.length; at += 4) if (points[at + 2]! > 150 && points[at + 2]! - points[at + 1]! > 90 && points[at]! - points[at + 1]! > 20) found += 1;
      return found;
    };
    if (!(shown instanceof HTMLVideoElement)) return count();
    let most = 0;
    for (let at = 0; at < shown.duration; at += 0.1) {
      const there = new Promise((done) => shown.addEventListener("seeked", done, { once: true }));
      shown.currentTime = at;
      await there;
      most = Math.max(most, count());
    }
    return most;
  }, [kind, data]);
}

const filmOf = (proven: Proven, flow: ProvenFlow): string => readPlayer(readFileSync(join(proven.folder!, "index.html"), "utf8")).media.find((each) => each.file === flow.video)!.base64;
const pictureOf = (proven: Proven, file: string): string => readFileSync(join(proven.folder!, file)).toString("base64");

async function recorded(use = ""): Promise<{ proven: Proven; flow: ProvenFlow }> {
  const proven = await prove("clicks", { baseURL: site.origin, use });
  const flow = proven.run!.flows[0]!;
  expect(flow.verdict, proven.said).toBe("proved");
  return { proven, flow };
}

test("each click shows in the recording, not in the evidence", async ({ page }) => {
  test.setTimeout(120_000);
  const { proven, flow } = await recorded(`htmlMoments: "checks"`);
  expect(proven.said.split(clicksNote).length - 1, "it says once when it can't").toBe(canShowClicks ? 0 : 1);
  const film: number = await violetIn(page, "video", filmOf(proven, flow));
  if (canShowClicks) expect(film).toBeGreaterThan(150);
  else expect(film).toBe(0);
  const checks = flow.events.filter((event) => event.shot);
  expect(checks.length).toBeGreaterThan(1);
  for (const check of checks) expect(await violetIn(page, "img", pictureOf(proven, check.shot!)), check.text).toBe(0);
  for (const check of checks.filter((each) => each.html)) expect(readFileSync(join(proven.folder!, check.html!), "utf8")).not.toContain("x-pw-");
});

test("it can be turned off", async ({ page }) => {
  const { proven, flow } = await recorded("showClicks: false");
  expect(proven.said).not.toContain(clicksNote);
  expect(await violetIn(page, "video", filmOf(proven, flow))).toBe(0);
});
