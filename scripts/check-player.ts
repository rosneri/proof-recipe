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

  // selftest-update recorded one variation again into a copy of this player. The copy speaks for
  // that one, and counts the ones it kept apart.
  const copy: string = fileURLToPath(new URL("../test-results/updated-player", import.meta.url));
  const updated = JSON.parse(readFileSync(`${copy}/run.json`, "utf8")) as ProofRun;
  const again = updated.flows.filter((flow) => !flow.recorded);
  expectThat(again.length === 1 && again[0]?.scenario?.name === "padded", "update: only the variation recorded again is replaced");
  expectThat(updated.flows.length === 9, "update: every other proof is still there");
  const after: Page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  await after.goto(`file://${copy}/index.html`);
  await after.locator("#exitfocus").click();
  expectThat((await after.locator("h1").innerText()) === "1 proved", "update: the headline is about the proof just recorded");
  expectThat((await after.locator(".filenote").innerText()).includes("Kept from earlier runs: 6 proved, 1 skipped, 1 failed as expected"), "update: the kept proofs are counted apart");
  // The three variations share a heading, and one of them is the new one.
  expectThat((await after.locator("#flows section p.mute", { hasText: ", recorded 20" }).count()) === 8, "update: each kept proof says when it was recorded");
  expectThat(existsSync(`${copy}.replaced/.gitignore`) && !existsSync(`${copy}/replaced`), "update: the previous player is kept outside the folder that is shared");
  await after.close();

  // Harbor's own rows are in the lane, matched by the tags of this proof's own requests.
  const first = JSON.parse(readFileSync(`${out}${run}/run.json`, "utf8")) as ProofRun;
  const recorded = first.flows.filter((flow) => flow.events.length > 0);
  expectThat(recorded.every((flow) => flow.trailRead && !flow.trailStandIn && flow.trail.some((row) => row.source !== "test" && row.matched === "trace")), "lane: every proof shows what Harbor's server did for it");
  expectThat(recorded.every((flow) => flow.trail.every((row) => row.matched !== "time")), "lane: nothing is matched by time only, so nothing may be another proof's");
  expectThat(first.commit !== "not known" && Boolean(first.commitNote?.startsWith("from the folder the app ran in")), "version: it is the commit of the folder Harbor runs in");

  // The result is the first thing read, and what is not proved says why without counting as failed.
  expectThat((await page.locator("h1").innerText()) === "7 proved, 1 skipped, 1 failed as expected", "result: the headline counts each kind of ending");
  const came = async (title: string): Promise<string> => page.locator("#flows > section", { has: page.locator("h2", { hasText: title }) }).locator(".came").innerText();
  expectThat((await came("a member pays the yearly dues")) === "– Skipped. Harbor has no payments yet.", "result: a skipped proof gives its reason");
  const known: string = await came("a half-typed name survives a reload");
  expectThat(known.startsWith("– Known failure") && known.includes('Expected the field “Display name” to hold "Ada Lov". Saw "Ada".'), "result: a known failure says what was expected and seen");
  expectThat((await page.locator("#flows > section", { hasText: "a half-typed name" }).locator(".lead").textContent())?.includes("Drafts kept between two devices") === true, "result: the card lists what the proof does not cover");

  const section: Locator = page.locator("#flows section", { hasText: "the profile page is kept as HTML" }).first();
  await section.scrollIntoViewIfNeeded();

  // The first mark is the overview card, which the proof already shows: the next one is the check.
  await section.getByRole("button", { name: "Mark ▸" }).click();
  await section.getByRole("button", { name: "Mark ▸" }).click();
  expectThat(await shown(page, section), "stopped on a mark with a capture: the page shows");

  await section.getByRole("button", { name: "Frame ▸" }).click();
  await section.getByRole("button", { name: "Frame ▸" }).click();
  await section.getByRole("button", { name: "Frame ▸" }).click();
  expectThat(!(await shown(page, section)), "stopped three frames after the mark: the video shows");

  await section.getByRole("button", { name: "◂ Mark" }).click();
  expectThat(await shown(page, section), "back on the mark: the page shows again");

  await section.locator(".reel").evaluate((reel) => (reel as HTMLVideoElement).play());
  await page.waitForTimeout(300);
  expectThat(!(await shown(page, section)), "while the video plays: the video shows");

  const group: Locator = page.locator("#flows section.group", { hasText: "a member changes their display name" }).first();
  await group.scrollIntoViewIfNeeded();
  expectThat(await group.getByRole("tab", { name: "Short", exact: true }).isVisible(), "variation tab shows the key as a Title Case title");
  expectThat(await group.getByRole("tab", { name: "Padded", exact: true }).isVisible(), "each variation tab has its own title");
  await group.getByRole("tab", { name: "Compare all" }).click();
  expectThat(await group.locator(".col h4", { hasText: "Names Over 24 Characters Are Refused" }).isVisible(), "compare view names the variation by its explicit title");
  expectThat((await group.locator(".col h4").allInnerTexts()).every((title) => !title.includes("too-long")), "compare view keeps the raw key out of the titles");

  await group.getByRole("tab", { name: "Padded", exact: true }).click();
  const twice: Locator = group.locator("section.variation").filter({ has: page.getByRole("heading", { name: "Padded", exact: true }) }).first();
  await twice.locator(".reel").evaluate((video) => {
    const clip = video as HTMLVideoElement;
    clip.pause();
    clip.currentTime = 0;
    clip.dispatchEvent(new Event("seeked"));
  });
  const lead: Locator = twice.locator(".lead");
  expectThat(await lead.isVisible(), "first frame of a variation: the explanation card shows, not the video");
  expectThat((await lead.innerText()).includes("Padded"), "the card names the variation by its Title Case key");
  expectThat((await lead.innerText()).includes("The header shows Ada Lovelace"), "the card lists the check about to play");
  const card: string = await lead.innerText();
  expectThat(card.includes("A crew member renames themselves on the profile page"), "the card says what the whole proof is about");
  expectThat(card.includes("Ada types her full name with extra spaces"), "the card describes this variation in plain language");
  expectThat(!/\bvalue\b/i.test(card) && !card.includes("padded"), "the card has no value line and no raw key");
  expectThat(await lead.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), "the card wraps its text, nothing runs off the side");
  await group.getByRole("tab", { name: "Names Over 24 Characters Are Refused", exact: true }).click();
  const refused: Locator = group.locator("section.variation").filter({ has: page.getByRole("heading", { name: "Names Over 24 Characters Are Refused" }) }).first();
  expectThat((await refused.locator(".lead").innerText()).includes("Names Over 24 Characters Are Refused"), "an explicit title replaces the Title Case key");
  await group.getByRole("tab", { name: "Padded", exact: true }).click();
  await twice.locator(".reel").evaluate((video) => (video as HTMLVideoElement).play());
  await page.waitForTimeout(300);
  expectThat(!(await lead.isVisible()), "once the video plays: the explanation card hides");

  // The overview card at the start of a variation is a moment of its own: the arrows land on it first.
  const intro: Locator = group.locator("section.variation").filter({ has: page.getByRole("heading", { name: "Padded", exact: true }) }).first();
  const introVideo = intro.locator(".reel");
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
  // Every proof opens on the card, variations or not.
  const plainCard = async (title: string): Promise<{ mark: number; visible: boolean; text: string; blanks: number }> => {
    const root: Locator = page.locator("#flows section", { hasText: title }).first();
    await root.scrollIntoViewIfNeeded();
    await root.locator(".reel").evaluate((video) => {
      const clip = video as HTMLVideoElement;
      clip.pause();
      clip.currentTime = 0;
      clip.dispatchEvent(new Event("seeked"));
    });
    const lead: Locator = root.locator(".lead");
    const visible: boolean = await lead.isVisible();
    return {
      mark: await root.locator(".mk.overview").count(),
      visible,
      text: visible ? await lead.innerText() : "",
      blanks: await lead.evaluate((node) => [...node.querySelectorAll("p, h3, ul, li")].filter((each) => !each.textContent?.trim()).length),
    };
  };
  const described = await plainCard("ada signs in and lands on her account");
  expectThat(described.mark === 1 && described.visible, "a plain proof opens on the card, with its mark");
  expectThat(described.text.includes("ada signs in and lands on her account"), "the plain card shows the title");
  expectThat(described.text.includes("Ada gets a password wrong once"), "the plain card shows the description");
  expectThat(described.text.includes("She lands on her profile"), "the plain card lists the checks to come");
  const bare = await plainCard("the profile page is kept as HTML");
  expectThat(bare.visible && bare.text.includes("The profile form shows"), "a proof with no description has a card with its checks");
  expectThat(bare.blanks === 0, "a card with no description has no empty element");

  // The right-hand diagrams open on Pages, and clicking a check there lands exactly on it.
  await page.locator("#exitfocus").click().catch(() => undefined);
  const diagrams: Locator = section.locator(".diagrams");
  expectThat((await diagrams.locator(".dtabs button").first().innerText()) === "Pages", "diagrams: Pages is the first tab");
  expectThat((await diagrams.locator(".dtabs button").first().getAttribute("aria-pressed")) === "true", "diagrams: Pages is the default view");
  const line: Locator = diagrams.locator(".view g.seek g.seek").first();
  expectThat((await line.count()) > 0, "diagrams: each check on a page card is its own click target");
  const wanted: number = Number(await line.getAttribute("data-at"));
  await line.dispatchEvent("click");
  const landed: number = await section.locator(".reel").evaluate((video) => (video as HTMLVideoElement).currentTime);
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
    return { video: root.querySelector(".screen .reel")?.getBoundingClientRect().toJSON(), caption: caption?.getBoundingClientRect().toJSON(), shown: !caption?.hidden };
  });
  expectThat(Boolean(both.shown && both.caption && both.video && apart(both.caption, both.video)), "player: the check caption does not overlap the video");

  const runFolder = `${out}${run}`;
  const proven = JSON.parse(readFileSync(`${runFolder}/run.json`, "utf8")) as ProofRun;

  // The video starts on a loaded page, and every mark still lands on what was on screen then.
  const viewer: Page = await browser.newPage();
  // tsx wraps named functions in a helper the page does not have.
  await viewer.evaluate("globalThis.__name = (value) => value");
  for (const flow of proven.flows) {
    const [opening] = flow.cuts ?? [];
    const film = flow.clips?.[opening?.page ?? 0];
    const recording = film?.file ? recordingOf(runFolder, film.file) : undefined;
    if (!film || !recording) continue;
    const marks = flow.events
      .filter((event) => event.kind === "check" && flow.clips?.[event.page ?? 0] === film && event.shot && existsSync(`${runFolder}/${event.shot}`))
      .map((event) => ({ at: event.at - film.from, shot: readFileSync(`${runFolder}/${event.shot}`).toString("base64") }));
    const seen = await viewer.evaluate(
      async ({ video, marks }) => {
        const clip = document.createElement("video");
        clip.muted = true;
        clip.src = URL.createObjectURL(await (await fetch("data:video/webm;base64," + video)).blob());
        await new Promise((done) => (clip.onloadeddata = done));
        const canvas = document.createElement("canvas");
        canvas.width = 160;
        canvas.height = 90;
        const paint = canvas.getContext("2d", { willReadFrequently: true })!;
        const grab = (source: CanvasImageSource): Uint8ClampedArray => {
          paint.drawImage(source, 0, 0, 160, 90);
          return paint.getImageData(0, 0, 160, 90).data;
        };
        const to = async (at: number): Promise<Uint8ClampedArray> => {
          await new Promise((done) => {
            clip.onseeked = done;
            clip.currentTime = at;
          });
          return grab(clip);
        };
        const share = (a: Uint8ClampedArray, b: Uint8ClampedArray): number => {
          let off = 0;
          for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 60) off++;
          return off / (a.length / 4);
        };
        const first = await to(0.001);
        const flat = new Uint8ClampedArray(first.length);
        for (let i = 0; i < flat.length; i += 4) flat.set(first.subarray(0, 4), i);
        const apart: number[] = [];
        for (const mark of marks) {
          const image = new Image();
          image.src = "data:image/png;base64," + mark.shot;
          await image.decode();
          // One frame after the mark: the HTML capture that follows may scroll the page.
          apart.push(share(await to(mark.at + 0.04), grab(image)));
        }
        return { drawn: share(first, flat), apart };
      },
      { video: Buffer.from(recording).toString("base64"), marks },
    );
    if (flow.flow.endsWith("on-a-phone")) expectThat(seen.drawn < 0.002, `${flow.title}: asked to keep the start, its video begins before the page`);
    else expectThat(seen.drawn > 0.01, `${flow.title}: the first frame is a drawn page (${(seen.drawn * 100).toFixed(1)}% drawn)`);
    const worst = Math.max(0, ...seen.apart);
    expectThat(seen.apart.length > 0 && worst < 0.08, `${flow.title}: every check mark lands on its screen (worst ${(worst * 100).toFixed(1)}% apart)`);
  }
  await viewer.close();
  for (const flow of proven.flows) {
    if (!flow.video) continue;
    const exported = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await exported.route("http://localhost/**", (route) => {
      const path: string = new URL(route.request().url()).pathname;
      if (!path.startsWith("/film/")) return route.fulfill({ body: exportPageOf(flow), contentType: "text/html; charset=utf-8" });
      return route.fulfill({ body: Buffer.from(recordingOf(runFolder, decodeURIComponent(path.slice(6))) ?? ""), contentType: "video/webm" });
    });
    await exported.goto("http://localhost/export");
    await exported.evaluate(() => window.ready);
    let overlapped = 0, inside = 0, frames = 0;
    for (const event of flow.events.filter((each) => each.kind === "check" || each.kind === "fail")) {
      await exported.evaluate((at) => window.show(at), event.at + 0.01);
      const boxes = await exported.evaluate(() => {
        return {
          video: document.querySelector(".reel")!.getBoundingClientRect().toJSON(),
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
