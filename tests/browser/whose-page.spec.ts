import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { cardSeconds, exportFlow, exportPageOf, exportRun, exportWithin, framesOf, recordingsOf, type Shown } from "../../src/export";
import { runIn } from "../../src/update";
import { clockOf, inVideo } from "../../src/clock";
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
  await page.locator("#topbar .all").click();
  await page.locator("dialog").getByRole("button", { name: title }).first().click();
  return page.locator(".shell.current .proof", { has: page.getByRole("heading", { name: title }) });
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

  // A viewer can stay on one of its pages, and go back to following the proof.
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

/** How far two pictures are apart, from 0 to 255, in the part of them where it is most, and what is there. Made small first, so that how an edge is drawn says little. */
async function apart(page: Page, one: Buffer, other: Buffer): Promise<{ most: number; where: string }> {
  return page.evaluate(async (pictures) => {
    const [a, b] = await Promise.all(
      pictures.map(async (each) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${each}`)).blob());
        // The size of the video first, as the export makes it.
        const full = new OffscreenCanvas(1280, 720);
        const to = full.getContext("2d")!;
        to.imageSmoothingQuality = "medium";
        to.drawImage(image, 0, 0, 1280, 720);
        const context = new OffscreenCanvas(160, 90).getContext("2d")!;
        context.imageSmoothingQuality = "high";
        context.drawImage(full, 0, 0, 160, 90);
        return context.getImageData(0, 0, 160, 90).data;
      }),
    );
    const far = [...a!].map((value, index) => Math.abs(value - b![index]!));
    const most = Math.max(...far);
    const dot = Math.floor(far.indexOf(most) / 4);
    const colour = (of: Uint8ClampedArray): string => of.slice(dot * 4, dot * 4 + 3).join();
    return { most, where: `${dot % 160},${Math.floor(dot / 160)} is ${colour(a!)} on the page and ${colour(b!)} in the video, and ${far.filter((each) => each > 20).length} more are over 20` };
  }, [one.toString("base64"), other.toString("base64")]);
}

test("the video is an MP4 that shows what the export page shows, from the card to the end", async ({ browser }) => {
  test.setTimeout(90_000);
  const flow = of("each check shows its own page");
  const films = recordingsOf(proven.folder!, flow);
  const size = { width: 1280, height: 720 };
  const made = await exportFlow(browser, flow, films, { ...size, where: "here" });
  expect([made.kind, made.why]).toEqual(["mp4", undefined]);
  expect(Buffer.from(made.video.subarray(4, 8)).toString()).toBe("ftyp");

  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 720 / 1080 });
  await context.route("http://localhost/**", (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    if (path === "/video") return route.fulfill({ body: Buffer.from(made.video), contentType: "video/mp4" });
    if (path === "/watch") return route.fulfill({ body: "<body style='margin:0;background:#000'><video muted style='display:block;width:100vw;height:100vh'></video>", contentType: "text/html" });
    if (path.startsWith("/film/")) return route.fulfill({ body: Buffer.from(films.get(path.slice(6))!) });
    return route.fulfill({ body: exportPageOf(flow, { where: "here" }), contentType: "text/html" });
  });
  const shown = await context.newPage();
  await shown.goto("http://localhost/export");
  const length = await shown.evaluate(() => window.ready);
  const watched = await context.newPage();
  await watched.goto("http://localhost/watch");
  const about = await watched.evaluate(async () => {
    const video = document.querySelector("video")!;
    video.src = URL.createObjectURL(await (await fetch("/video")).blob());
    await new Promise((done, fail) => ((video.oncanplaythrough = done), (video.onerror = () => fail(new Error(video.error?.message)))));
    return { width: video.videoWidth, height: video.videoHeight, length: video.duration };
  });
  const times: Shown[] = [...Array.from({ length: Math.round(cardSeconds(flow) * 25) }, () => ({ film: 0, seen: 0, card: true as const })), ...framesOf(flow, length, 25)];
  expect(about).toEqual({ ...size, length: expect.closeTo(times.length / 25, 1) });

  // The export pictures its page through DevTools, at the page's full size. Playwright's screenshot is of the smaller size, where some fonts have other edges.
  const devtools = await context.newCDPSession(shown);
  const pictured = async (): Promise<Buffer> => Buffer.from((await devtools.send("Page.captureScreenshot", { format: "png" })).data, "base64");
  // In the middle of what each check says, and on the card.
  const looked = [10, ...flow.events.flatMap((event, index) => (event.kind === "check" ? [times.findIndex((time) => !time.card && time.seen >= clockOf(flow, inVideo).moments[index]! + 0.6)] : []))];
  for (const index of looked) {
    const { film, seen, card } = times[index]!;
    await shown.evaluate((at) => window.show(at.film, at.seen, at.card), { film, seen, card });
    await watched.evaluate((at) => new Promise((done) => {
      const video = document.querySelector("video")!;
      video.onseeked = () => requestAnimationFrame(() => requestAnimationFrame(done));
      video.currentTime = at;
    }), (index + 0.5) / 25);
    const { most, where } = await apart(watched, await pictured(), await watched.screenshot());
    expect.soft(most, `at ${(index / 25).toFixed(1)} s, ${where}`).toBeLessThan(25);
  }
  await context.close();
});

test("a video can be cut to its checks, and kept under a size", async ({ browser }) => {
  test.setTimeout(90_000);
  const flow = of("each check shows its own page");
  const films = recordingsOf(proven.folder!, flow);
  const whole = await exportFlow(browser, flow, films, { width: 640, height: 360 });
  const large = await exportFlow(browser, flow, films);
  const most = Math.round(large.video.length * 0.6);
  const fits = await exportWithin(browser, flow, films, most);
  expect(fits.video.length).toBeLessThan(most);
  expect(fits.length).toBe(large.length);
  // The same proof with only its first check: what comes after that goes.
  const cut = await exportFlow(browser, { ...flow, events: flow.events.slice(0, flow.events.findIndex((event) => event.kind === "check") + 1) }, films, { width: 640, height: 360, cut: true });
  expect(cut.length).toBeLessThan(whole.length - 2);
  expect(cut.video.length).toBeLessThan(whole.video.length);
  // The recording alone: no card before it, and no stops in it.
  const bare = await exportFlow(browser, flow, films, { width: 640, height: 360, layout: false });
  expect(bare.length).toBeLessThan(whole.length - cardSeconds(flow) - 0.5);
  // The minimal layout: no card, and still the stops at its checks.
  const minimal = await exportFlow(browser, flow, films, { width: 640, height: 360, minimal: true });
  const values = flow.events.filter((event) => event.kind === "check" && event.valuesOnly).length;
  expect(minimal.length).toBeCloseTo(whole.length - cardSeconds(flow) - values * inVideo, 0);
  expect(minimal.length).toBeGreaterThan(bare.length);
  // A check of a value shows nothing on screen, so the minimal layout neither says it nor stops for it.
  const unseen = { ...flow, events: [...flow.events, { at: flow.events.at(-1)!.at, kind: "check" as const, text: "A value", valuesOnly: true as const }] };
  expect((await exportFlow(browser, unseen, films, { width: 640, height: 360, minimal: true })).length).toBeCloseTo(minimal.length, 1);
  const slow = await exportFlow(browser, flow, films, { width: 640, height: 360, minimal: true, pause: 2 });
  expect(slow.length).toBeGreaterThan(minimal.length + 1);
});

test("a player someone sent, under any name, makes videos beside it", async ({ browser }) => {
  test.setTimeout(90_000);
  const folder = mkdtempSync(join(tmpdir(), "proof-sent-"));
  const sent = join(folder, "From Dana.html");
  copyFileSync(join(proven.folder!, "index.html"), sent);
  const said: string[] = [];
  // As in a browser that can't make H.264, so that the reason is told.
  const without = { newContext: async (options: object) => {
    const context = await browser.newContext(options);
    await context.addInitScript("const can = VideoEncoder.isConfigSupported.bind(VideoEncoder); VideoEncoder.isConfigSupported = async (config) => (config.codec.startsWith('avc') ? { supported: false } : can(config));");
    return context;
  } } as unknown as Browser;
  const name = "each check shows its own page";
  const [webm] = await exportRun(without, sent, runIn(sent), { only: name, width: 640, height: 360, log: (line) => said.push(line) });
  expect(webm).toMatch(/^From Dana-videos\/.*\.webm$/);
  expect(said.join("\n")).toContain("It is a WebM, because the browser that made it can't write MP4. Safari and QuickTime may not play it.");
  await exportRun(browser, sent, runIn(sent), { only: name, width: 640, height: 360 });
  expect(readdirSync(join(folder, "From Dana-videos"))).toEqual([webm!.replace("From Dana-videos/", "").replace(".webm", ".mp4")]);
});

test("one command makes the clip, a picture and the summary for a pull request", () => {
  test.setTimeout(90_000);
  const said = execFileSync("npx", ["tsx", "src/cli.ts", "pr", proven.folder!, "--flow", "each check shows its own page"], { encoding: "utf8" });
  const folder = join(proven.folder!, "pull-request");
  const [clip, picture, ...others] = readdirSync(folder).filter((name) => /\.(mp4|png)$/.test(name));
  expect(others).toEqual([]);
  expect(said).toContain(`Clip: ${clip}, `);
  expect(readFileSync(join(folder, "comment.md"), "utf8")).toContain(`\n\n![](./${clip})\n\n- ✓ Ada sees it saved\n`);
  expect(readFileSync(join(folder, picture!)).subarray(1, 4).toString()).toBe("PNG");
  expect(readFileSync(join(folder, clip!)).length).toBeLessThan(10_000_000);
});
