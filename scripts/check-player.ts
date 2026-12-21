import { chromium, type Locator, type Page } from "@playwright/test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { exportPageOf, recordingOf } from "../src/export.js";
import type { ProofRun } from "../src/types.js";
import { fileURLToPath } from "node:url";

/**
 * Opens the player the selftest just wrote and checks what a viewer sees: the page as HTML shows
 * only while stopped on its mark, never while the video plays or after stepping away from it.
 */
const out: string = fileURLToPath(new URL("../out/", import.meta.url));
const run: string | undefined = readdirSync(out).sort().at(-1);
if (!run || !existsSync(`${out}${run}/index.html`)) throw new Error("No player in out/: run the selftest first.");

const chromiumPath: string | undefined = process.env.PROOF_CHROMIUM;
const browser = await chromium.launch(chromiumPath ? { executablePath: chromiumPath } : {});
const failures: string[] = [];

function expectThat(ok: boolean, what: string): void {
  process.stdout.write(`${ok ? "ok  " : "FAIL"} ${what}\n`);
  if (!ok) failures.push(what);
}

async function shown(page: Page, section: Locator): Promise<boolean> {
  return section.locator("iframe.page").evaluate((frame) => !(frame as HTMLIFrameElement).hidden);
}

try {
  const page: Page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  await page.goto(`file://${out}${run}/index.html`);
  await page.locator("#exitfocus").click().catch(() => undefined);
  const section: Locator = page.locator("#flows section", { hasText: "the profile page is kept as HTML" }).first();
  await section.scrollIntoViewIfNeeded();

  await section.getByRole("button", { name: "Mark ▸" }).click();
  expectThat(await shown(page, section), "stopped on a mark with a capture: the page shows");

  await section.getByRole("button", { name: "Frame ▸" }).click();
  await section.getByRole("button", { name: "Frame ▸" }).click();
  await section.getByRole("button", { name: "Frame ▸" }).click();
  expectThat(!(await shown(page, section)), "stopped three frames after the mark: the video shows");

  await section.getByRole("button", { name: "◂ Mark" }).click();
  expectThat(await shown(page, section), "back on the mark: the page shows again");

  await section.locator("video").evaluate((video) => (video as HTMLVideoElement).play());
  await page.waitForTimeout(300);
  expectThat(!(await shown(page, section)), "while the video plays: the video shows");

  const group: Locator = page.locator("#flows section.group", { hasText: "a member changes their display name" }).first();
  await group.scrollIntoViewIfNeeded();
  expectThat(await group.getByRole("tab", { name: "A short name is saved as typed" }).isVisible(), "variation tab shows its description, not only the slug");
  expectThat(await group.getByRole("tab", { name: "Spaces around a name are trimmed" }).isVisible(), "each variation tab has its own description");
  await group.getByRole("tab", { name: "Compare all" }).click();
  expectThat(await group.locator(".col h4", { hasText: "A name over 24 characters is refused" }).isVisible(), "compare view names the variation by its description");
  expectThat(await group.locator(".col .params", { hasText: "too-long" }).first().isVisible(), "compare view still shows the slug beside the description");

  await group.getByRole("tab", { name: "Spaces around a name are trimmed" }).click();
  const twice: Locator = group.locator("section.variation").filter({ has: page.getByRole("heading", { name: "Spaces around a name are trimmed" }) }).first();
  await twice.locator("video").evaluate((video) => {
    const clip = video as HTMLVideoElement;
    clip.pause();
    clip.currentTime = 0;
    clip.dispatchEvent(new Event("seeked"));
  });
  const lead: Locator = twice.locator(".lead");
  expectThat(await lead.isVisible(), "first frame of a variation: the explanation card shows, not the video");
  expectThat((await lead.innerText()).includes("Spaces around a name are trimmed"), "the card names the variation");
  expectThat((await lead.innerText()).includes("The header shows Ada Lovelace"), "the card lists the check about to play");
  await twice.locator("video").evaluate((video) => (video as HTMLVideoElement).play());
  await page.waitForTimeout(300);
  expectThat(!(await lead.isVisible()), "once the video plays: the explanation card hides");

  // The overview card at the start of a variation is a moment of its own: the arrows land on it first.
  const intro: Locator = group.locator("section.variation").filter({ has: page.getByRole("heading", { name: "Spaces around a name are trimmed" }) }).first();
  const introVideo = intro.locator("video");
  expectThat((await intro.locator(".mk.overview").count()) === 1, "variation: the overview is a mark on the timeline");
  await introVideo.evaluate((video) => { const clip = video as HTMLVideoElement; clip.pause(); clip.currentTime = 1; clip.dispatchEvent(new Event("seeked")); });
  await intro.locator(".player").focus();
  for (let i = 0; i < 12 && !(await intro.locator(".lead").isVisible()); i++) await page.keyboard.press("ArrowLeft");
  expectThat(await intro.locator(".lead").isVisible(), "variation: ← from the first mark lands on the overview card");
  expectThat(await intro.locator(".mk.overview.picked").count() === 1, "variation: the overview mark is the picked one");
  await page.keyboard.press("ArrowRight");
  expectThat(!(await intro.locator(".lead").isVisible()), "variation: → from the overview goes on to the first mark");
  await page.keyboard.press("ArrowLeft");
  expectThat(await intro.locator(".lead").isVisible(), "variation: ← goes back to the overview");
  const plain = section.locator(".mk.overview");
  expectThat((await plain.count()) === 0, "a proof without variations has no overview mark");

  // The overview: one timeline per proof, a playhead, and a way back to any moment.
  await page.locator("#exitfocus").click().catch(() => undefined);
  const overview: Locator = page.locator("#overview");
  expectThat(await overview.isVisible(), "overview: shown above the proofs");
  const rows: Locator = overview.locator(".ovrow");
  expectThat((await rows.count()) >= 5, "overview: a row for every proof and variation");
  const profile: Locator = overview.locator(".ovrow", { hasText: "the profile page is kept as HTML" }).first();
  expectThat((await profile.locator(".ovtick").count()) > 0, "overview: the proof's checks are moments on its timeline");
  const tick: Locator = profile.locator(".ovtick").last();
  const at: number = Number((/at ([\d.]+) s/.exec((await tick.getAttribute("aria-label")) ?? "") ?? [])[1]);
  await tick.click();
  const time: number = await section.locator("video").evaluate((video) => (video as HTMLVideoElement).currentTime);
  expectThat(Math.abs(time - at) < 0.05, "overview: clicking a moment puts the video on it");
  expectThat(await section.locator("video").evaluate((video) => (video as HTMLVideoElement).paused), "overview: the video stops on that moment");
  expectThat((await profile.locator(".ovhead").evaluate((head) => (head as HTMLElement).style.left)) !== "0%", "overview: the playhead moved to the moment");
  await page.keyboard.press("ArrowLeft");
  const before: number = await section.locator("video").evaluate((video) => (video as HTMLVideoElement).currentTime);
  expectThat(before < time, "overview: ← still jumps to the previous mark after going back to a moment");

  await page.locator("#focustoggle").click();
  const second: Locator = overview.locator(".ovrow").nth(1);
  await second.locator(".ovtick").first().click();
  expectThat(await second.evaluate((row) => row.classList.contains("current")), "overview: in the focused view, clicking a moment opens that proof");
  await page.keyboard.press("ArrowDown");
  expectThat(!(await second.evaluate((row) => row.classList.contains("current"))), "overview: ↓ still moves to the next proof");

  // The right-hand diagrams open on Pages, and clicking a check there lands exactly on it.
  await page.locator("#exitfocus").click().catch(() => undefined);
  const diagrams: Locator = section.locator(".diagrams");
  expectThat((await diagrams.locator(".dtabs button").first().innerText()) === "Pages", "diagrams: Pages is the first tab");
  expectThat((await diagrams.locator(".dtabs button").first().getAttribute("aria-pressed")) === "true", "diagrams: Pages is the default view");
  const line: Locator = diagrams.locator(".view g.seek g.seek").first();
  expectThat((await line.count()) > 0, "diagrams: each check on a page card is its own click target");
  const wanted: number = Number(await line.getAttribute("data-at"));
  await line.dispatchEvent("click");
  const landed: number = await section.locator("video").evaluate((video) => (video as HTMLVideoElement).currentTime);
  expectThat(Math.abs(landed - wanted - 0.001) < 0.02, "diagrams: clicking a check lands on its moment, not before it");
  expectThat((await section.locator(".caption").innerText()).includes(((await line.locator("title").textContent()) ?? "?").slice(0, 20)), "diagrams: the caption shows that check");

  // Moving between proofs does not wrap: the ends stay put and say so.
  const toast: Locator = page.locator("#toast");
  const what: Locator = page.locator("#focuswhat");
  await page.locator("#focustoggle").click().catch(() => undefined);
  if (!(await page.locator("body.focus").count())) await page.locator("#focustoggle").click();
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowUp");
  const firstTitle: string = await what.innerText();
  expectThat(firstTitle.includes("(1 of "), "navigation: ↑ repeatedly reaches the first proof");
  await page.keyboard.press("ArrowUp");
  expectThat((await what.innerText()) === firstTitle, "navigation: ↑ on the first proof does not wrap to the last");
  expectThat(await toast.isVisible() && (await toast.innerText()).includes("first"), "navigation: a toast says it is the first proof");
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowDown");
  const lastTitle: string = await what.innerText();
  expectThat(/\((\d+) of \1\)/.test(lastTitle), "navigation: ↓ repeatedly reaches the last proof");
  await page.keyboard.press("ArrowDown");
  expectThat((await what.innerText()) === lastTitle, "navigation: ↓ on the last proof does not wrap to the first");
  expectThat(await toast.isVisible() && (await toast.innerText()).includes("last"), "navigation: a toast says it is the last proof");

  // A check's caption never covers the recording: it sits in its own strip, apart from the video, in the player and in the exported video.
  const long: Locator = page.locator("#flows section", { hasText: "grace sees the name ada saved" }).first();
  const apart = (a: { top: number; bottom: number; left: number; right: number }, b: { top: number; bottom: number; left: number; right: number }): boolean =>
    a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5 || a.right <= b.left + 0.5 || b.right <= a.left + 0.5;
  await page.locator("#exitfocus").click().catch(() => undefined);
  const playerSection: Locator = (await long.count()) ? long : section;
  await playerSection.scrollIntoViewIfNeeded();
  await playerSection.locator(".mk").last().click();
  const both = await playerSection.evaluate((root) => {
    const caption = root.querySelector(".overlay") as HTMLElement | null;
    return { video: root.querySelector(".screen video")?.getBoundingClientRect().toJSON(), caption: caption?.getBoundingClientRect().toJSON(), shown: !caption?.hidden };
  });
  expectThat(Boolean(both.shown && both.caption && both.video && apart(both.caption, both.video)), "player: the check caption does not overlap the video");

  const runFolder = `${out}${run}`;
  const proven = JSON.parse(readFileSync(`${runFolder}/run.json`, "utf8")) as ProofRun;
  for (const flow of proven.flows) {
    const recording = flow.video ? recordingOf(runFolder, flow.video) : undefined;
    if (!recording) continue;
    const exported = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await exported.route("http://localhost/**", (route) =>
      new URL(route.request().url()).pathname === "/video.webm"
        ? route.fulfill({ body: Buffer.from(recording), contentType: "video/webm" })
        : route.fulfill({ body: exportPageOf(flow), contentType: "text/html; charset=utf-8" }),
    );
    await exported.goto("http://localhost/export");
    await exported.evaluate(() => window.ready);
    let overlapped = 0, inside = 0, frames = 0;
    for (const event of flow.events.filter((each) => each.kind === "check" || each.kind === "fail")) {
      await exported.evaluate((at) => window.show(at), event.at + 0.01);
      const boxes = await exported.evaluate(() => {
        return {
          video: document.getElementById("video")!.getBoundingClientRect().toJSON(),
          cap: document.getElementById("cap")!.getBoundingClientRect().toJSON(),
          stage: document.getElementById("stage")!.getBoundingClientRect().toJSON(),
        };
      });
      frames += 1;
      if (!apart(boxes.cap, boxes.video)) overlapped += 1;
      if (boxes.cap.bottom > boxes.stage.bottom + 0.5 || boxes.cap.top < boxes.stage.top) inside += 1;
    }
    expectThat(overlapped === 0 && inside === 0 && frames > 0, `export: ${flow.title}: no check caption overlaps the video (${frames} checks)`);
    await exported.close();
  }
} finally {
  await browser.close();
}

if (failures.length > 0) {
  process.stderr.write(`${failures.length} player check(s) failed.\n`);
  process.exitCode = 1;
}
