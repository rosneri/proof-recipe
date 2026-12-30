import { chromium, type Locator, type Page } from "@playwright/test";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { clockOf, inVideo } from "../src/clock.js";
import { artifactOf } from "../src/artifact.js";
import { exportPageOf, recordingOf } from "../src/export.js";
import type { ProofRun } from "../src/types.js";
import { fileURLToPath } from "node:url";
import { newestIn } from "../src/runs.js";

/**
 * Opens the player the selftest just wrote and checks what a viewer sees: the page as HTML shows
 * only while stopped on its mark, never while the video plays or after stepping away from it.
 */
const out: string = fileURLToPath(new URL("../out/", import.meta.url));
const run: string | undefined = newestIn(out);
if (!run || !existsSync(`${out}${run}/index.html`)) throw new Error("No player in out/: run the selftest first.");

const chromiumPath: string | undefined = process.env.PROOF_CHROMIUM;
const browser = await chromium.launch(chromiumPath ? { executablePath: chromiumPath } : {});
const failures: string[] = [];

function expectThat(ok: boolean, what: string): void {
  process.stdout.write(`${ok ? "ok  " : "FAIL"} ${what}\n`);
  if (!ok) failures.push(what);
}

/** The deck of the player on screen: its clock, which counts the holds. */
async function deck<T>(section: Locator, read: string): Promise<T> {
  return section.locator(".player").first().evaluate((node, code) => new Function("deck", `return ${code}`)((node as unknown as { deck: unknown }).deck) as unknown, read) as Promise<T>;
}

async function saved(section: Locator): Promise<boolean> {
  return section.locator("iframe.page").first().evaluate((frame) => !(frame as HTMLIFrameElement).hidden);
}

const wide = { viewport: { width: 1440, height: 900 } };

try {
  const page: Page = await browser.newPage(wide);
  page.on("pageerror", (error) => expectThat(false, `no error in the page's script (${error.message})`));
  await page.goto(`file://${out}${run}/index.html`);
  expectThat((await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--bg"))).trim().match(/^#(0f1b2a|f7fafd)$/) !== null, "the player has the theme's colours");
  const current: Locator = page.locator(".shell.current");

  // selftest-update recorded one variation again into a copy of this player. The copy speaks for
  // that one, and counts the ones it kept apart.
  const copy: string = fileURLToPath(new URL("../test-results/updated-player", import.meta.url));
  const updated = JSON.parse(readFileSync(`${copy}/run.json`, "utf8")) as ProofRun;
  const again = updated.flows.filter((flow) => !flow.recorded);
  expectThat(again.length === 1 && again[0]?.scenario?.name === "padded", "update: only the variation recorded again is replaced");
  expectThat(updated.flows.length === 10, "update: every other proof is still there");
  const after: Page = await browser.newPage(wide);
  await after.goto(`file://${copy}/index.html`);
  expectThat((await after.locator("h1").innerText()) .startsWith("1 proved · from earlier runs: "), "update: the headline is about the proof just recorded");
  expectThat((await after.locator(".filenote").innerText()).includes("Kept from earlier runs: 7 proved, 1 skipped, 1 failed as expected"), "update: the kept proofs are counted apart");
  expectThat(existsSync(`${copy}.replaced/.gitignore`) && !existsSync(`${copy}/replaced`), "update: the previous player is kept outside the folder that is shared");
  await after.close();

  // Harbor's own rows are in the lane, matched by the tags of this proof's own requests.
  const first = JSON.parse(readFileSync(`${out}${run}/run.json`, "utf8")) as ProofRun;
  const recorded = first.flows.filter((flow) => flow.events.length > 0);
  expectThat(recorded.every((flow) => flow.trailRead && !flow.trailStandIn && flow.trail.some((row) => row.source !== "test" && row.matched === "trace")), "lane: every proof shows what Harbor's server did for it");
  expectThat(recorded.every((flow) => flow.trail.every((row) => row.matched !== "time")), "lane: nothing is matched by time only, so nothing may be another proof's");
  expectThat(first.commit !== "not known" && Boolean(first.commitNote?.startsWith("from the folder the app ran in")), "version: it is the commit of the folder Harbor runs in");
  expectThat(first.flows.every((flow) => flow.again?.startsWith("npm run prove -- ") && flow.again.includes(flow.flow)), "again: every proof carries the command that records it");

  // The first screen: the result, the claim, the version, a real picture and one Play.
  expectThat((await page.title()) === "✓ ada signs in and lands on her account · 8 of 10 proved · Harbor: signing in, and changing your name", "first screen: the tab says the result and the proof");
  const seen: string = await current.innerText();
  expectThat(seen.startsWith("✓ Proved") && seen.includes("ada signs in and lands on her account") && seen.includes(`commit ${first.commit}`), "first screen: the result, the claim and the version");
  expectThat((await page.locator("#topbar").innerText()).includes("8 proved, 1 skipped, 1 failed as expected"), "first screen: the bar counts each kind of ending");
  expectThat(seen.includes("Harbor: signing in, and changing your name · github.com/rosneri/proof-recipe/tree/main/flows/selftest"), "first screen: what the run is about, with its link");
  const card: Locator = current.locator(".lead");
  expectThat(await card.locator(".still").evaluate((image) => (image as HTMLImageElement).naturalWidth > 0), "first screen: the card is over a real picture of the proof");
  expectThat((await card.getByRole("button", { name: /Play/ }).count()) === 1 && /Play\s*0:\d\d/.test(await card.locator(".start").innerText()), "first screen: one Play button, with the length");
  expectThat((await card.innerText()).includes("Ada gets a password wrong once") && (await card.innerText()).includes("All 5 checks held"), "first screen: the card says what is proved and what held");

  // One row of controls, and nothing on the recording.
  const tops: number[] = await current.locator(".controls > :not(.gap, .settings)").evaluateAll((all) => all.map((each) => { const at = each.getBoundingClientRect(); return Math.round(at.top + at.height / 2); }));
  expectThat(Math.max(...tops) - Math.min(...tops) <= 2 && tops.length <= 8, "controls: they are one row");
  const bottom: number = await current.locator(".controls").evaluate((row) => row.getBoundingClientRect().bottom);
  expectThat(bottom <= 900, `controls: the video, its caption and the controls fit one window (they end at ${Math.round(bottom)})`);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(300);
  const over: string[] = await current.locator(".screen").evaluate((screen) => {
    const box = screen.getBoundingClientRect();
    const spots = [0.05, 0.25, 0.5, 0.75, 0.95].flatMap((x) => [0.05, 0.25, 0.5, 0.75, 0.95].map((y) => document.elementFromPoint(box.left + box.width * x, box.top + box.height * y)));
    return [...new Set(spots.map((each) => each?.tagName ?? "nothing"))];
  });
  expectThat(over.length === 1 && over[0] === "VIDEO", `player: nothing lies over the recording (${over.join(", ")})`);
  const line: string = await current.locator(".caption").innerText();
  expectThat(line.includes("Step 2 of 4") && line.includes("✓ Harbor says the details do not match"), "caption: the step and its check, once, under the video");
  await page.keyboard.press("?");
  expectThat((await page.locator("dialog[open]").innerText()).includes("Previous or next check"), "keys: ? lists them");
  await page.keyboard.press("Escape");

  // The list of every proof is a click away from any of them.
  await page.keyboard.press("l");
  const list: string = await page.locator("dialog[open]").innerText();
  expectThat(list.includes("Harbor has no payments yet.") && list.includes("grace sees the name ada saved") && list.indexOf("half-typed") < list.indexOf("Proved"), "list: every proof with its result, the unusual ones first");
  await page.locator("dialog").getByRole("button", { name: /the profile page is kept as HTML/ }).click();
  expectThat((await current.locator("h2").innerText()).startsWith("the profile page is kept as HTML"), "list: it goes to the proof");

  // The page as HTML shows only while stopped on its moment.
  await page.waitForTimeout(400);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(100);
  expectThat(await saved(current), "stopped on a mark with a capture: the page shows");
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("Shift+ArrowRight");
  expectThat(!(await saved(current)), "stopped three frames after the mark: the video shows");
  await page.keyboard.press("ArrowLeft");
  expectThat(await saved(current), "back on the mark: the page shows again");
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  expectThat(!(await saved(current)), "while the video plays: the video shows");
  await page.keyboard.press("Space");
  for (let i = 0; i < 12 && !(await current.locator(".lead").isVisible()); i += 1) await page.keyboard.press("ArrowLeft");
  expectThat((await current.locator(".lead").isVisible()) && (await current.locator(".mk.overview.picked").count()) === 1, "← from the first mark lands on the card");
  await page.keyboard.press("ArrowRight");
  expectThat(!(await current.locator(".lead").isVisible()), "→ from the card goes on to the first check");

  // A claim with variations is one proof.
  await page.keyboard.press("ArrowUp");
  expectThat((await current.locator("h2").innerText()) === "a member changes their display name", "variations: they are one proof, under their claim");
  const tabs: string[] = (await current.getByRole("tab").allInnerTexts()).map((each) => each.trim());
  expectThat(JSON.stringify(tabs) === JSON.stringify(["✓ Short", "✓ Padded", "✓ Names Over 24 Characters Are Refused", "✓ On A Phone", "⇄ Compare all"]), `variations: each has its title and its result (${tabs.join(" | ")})`);
  await current.getByRole("tab", { name: "Padded" }).click();
  const padded: string = await current.locator(".variation:not([hidden]) .lead").innerText();
  expectThat(padded.includes("A crew member renames themselves on the profile page") && padded.includes("Ada types her full name with extra spaces") && padded.includes("The header shows Ada Lovelace"), "variations: the card says what the claim is, what this one does, and what held");
  expectThat((await current.locator(".variation:not([hidden]) .where").innerText()).includes('typed "  Ada Lovelace  "') || (await current.locator(".variation:not([hidden]) .where").textContent())!.includes('typed "'), "variations: a value with spaces is quoted");
  await current.getByRole("tab", { name: "Compare all" }).click();
  await page.waitForTimeout(300);
  const heads: number[] = await current.locator(".compare .steps:not(.same *) .st").evaluateAll((all) => all.map((each) => Math.round(each.getBoundingClientRect().top)));
  expectThat(heads.length >= 3 && new Set(heads.slice(0, 3)).size === 1, "compare: the same step stands at the same height in each");
  expectThat((await current.locator(".compare > .steps img").evaluateAll((all) => all.filter((image) => (image as HTMLImageElement).naturalWidth > 0).length)) >= 3, "compare: each step has its picture");
  await current.locator(".compare > .steps .said").nth(2).click();
  expectThat((await current.getByRole("tab", { selected: true }).innerText()).includes("Padded") && !(await current.locator(".variation:not([hidden]) .lead").isVisible()), "compare: a check in it goes to that moment");

  // Moving between proofs does not wrap: the ends stay put and say so.
  const toast: Locator = page.locator("#toast");
  const place: Locator = page.locator("#topbar .place");
  for (let i = 0; i < 9; i += 1) await page.keyboard.press("ArrowUp");
  expectThat((await place.innerText()).startsWith("1 of ") && (await toast.innerText()).includes("first"), "navigation: ↑ on the first proof stays, and says so");
  for (let i = 0; i < 9; i += 1) await page.keyboard.press("ArrowDown");
  expectThat(/^(\d+) of \1$/.test(await place.innerText()) && (await toast.innerText()).includes("last"), "navigation: ↓ on the last proof stays, and says so");
  expectThat((await current.locator(".came").innerText()) === "– Skipped. Harbor has no payments yet.", "result: a skipped proof gives its reason");
  await page.keyboard.press("ArrowUp");
  const known: string = await current.locator(".came").innerText();
  expectThat(known.startsWith("– Known failure") && known.includes('Expected the field “Display name” to hold "Ada Lov". Saw "Ada".'), "result: a known failure says what was expected and seen");
  expectThat((await current.locator(".lead").innerText()).includes("Drafts kept between two devices"), "result: the card lists what the proof does not cover");
  const failure: string = await current.locator(".came .jump").innerText();
  await current.locator(".came .jump").click();
  expectThat(failure === `at ${(await current.locator(".time").innerText()).split(" / ")[0]}` && (await current.locator(".caption").innerText()).includes("✕"), "result: its moment is a click away, and is the time the player shows");

  // The diagrams: clicking a check lands exactly on it.
  await page.keyboard.press("l");
  await page.locator("dialog").getByRole("button", { name: /grace sees the name/ }).click();
  const diagrams: Locator = current.locator(".diagrams");
  expectThat((await diagrams.locator(".dtabs button").allInnerTexts()).join() === "Pages,Sequence" && (await diagrams.locator(".dtabs button").first().getAttribute("aria-pressed")) === "true", "diagrams: Pages is the first tab, and the default");
  const spot: Locator = diagrams.locator(".view g.seek", { hasText: "✓ " }).last();
  const wanted: number = Number(await spot.getAttribute("data-at"));
  await spot.dispatchEvent("click");
  const late: number = (await deck<number>(current, "deck.film(deck.time)")) - wanted;
  expectThat(late > -0.02 && late < 0.12, "diagrams: clicking a check lands on its moment");
  expectThat((await current.locator(".caption").innerText()).includes(((await spot.locator("title").textContent()) ?? "?").slice(0, 20)), "diagrams: the caption shows that check");
  await diagrams.getByRole("button", { name: "Sequence" }).click();
  const headless: string[] = await diagrams.locator(".view svg").evaluate((svg) => [...svg.querySelectorAll("[marker-end]")].filter((line) => !svg.querySelector(line.getAttribute("marker-end")!.slice(4, -1))).map((line) => line.outerHTML.slice(0, 80)));
  expectThat(headless.length === 0 && (await page.locator("marker").evaluateAll((all) => new Set(all.map((each) => each.id)).size === all.length)), "diagrams: every arrow has its own head");

  // Full screen keeps the captions, the timeline and the keys, and the next proof stays in it.
  await page.keyboard.press("p");
  await page.waitForTimeout(300);
  await page.keyboard.press("ArrowRight");
  const kept: boolean[] = await Promise.all([".caption", ".track", ".controls", ".screen"].map((each) => current.locator(each).isVisible()));
  expectThat(kept.every(Boolean) && !(await page.locator("#topbar").isVisible()) && (await current.locator(".screen").evaluate((screen) => screen.clientHeight)) > 600, "full screen: the recording is large, and the caption, timeline and controls stay");
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(500);
  expectThat((await current.locator("h2").textContent()) === "ada renames herself on her phone" && (await page.evaluate(() => document.body.classList.contains("present"))), "full screen: the next proof stays in it");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(400);
  const tall = await current.locator(".screen").evaluate((screen) => {
    const video = [...screen.querySelectorAll("video")].find((each) => !each.hidden)!;
    return { fits: getComputedStyle(video).objectFit, box: video.getBoundingClientRect().height, window: innerHeight, shape: video.videoHeight / video.videoWidth };
  });
  expectThat(tall.shape > 1.5 && tall.fits === "contain" && tall.box < tall.window, "full screen: a phone's recording is whole");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  expectThat(!(await page.evaluate(() => document.body.classList.contains("present"))), "full screen: Esc ends it");
  await page.close();

  const runFolder = `${out}${run}`;
  const proven: ProofRun = first;
  const apart = (a: { top: number; bottom: number; left: number; right: number }, b: { top: number; bottom: number; left: number; right: number }): boolean =>
    a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5 || a.right <= b.left + 0.5 || b.right <= a.left + 0.5;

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
      await exported.evaluate(([film, seen]) => window.show(film!, seen!), [event.at, clockOf(flow, inVideo).moments[flow.events.indexOf(event)]!]);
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

  // The page for an artifact is one file: it plays from a folder with nothing else in it, and in a viewer that puts
  // a file into a page piece by piece, so that the script runs before the recordings after it are there.
  const lone: string = fileURLToPath(new URL("../test-results/artifact", import.meta.url));
  rmSync(lone, { recursive: true, force: true });
  mkdirSync(lone, { recursive: true });
  const made = artifactOf(runFolder);
  writeFileSync(`${lone}/artifact.html`, made.html);
  copyFileSync(`${lone}/artifact.html`, `${lone}/alone.html`);
  const plays = (shown: Page): Promise<boolean> =>
    shown
      .waitForFunction(() => [...document.querySelectorAll(".shell.current video")].some((video) => (video as HTMLVideoElement).readyState > 0 && (video as HTMLVideoElement).src.startsWith("blob:")), undefined, { timeout: 8000 })
      .then(() => true, () => false);
  const single: Page = await browser.newPage(wide);
  await single.goto(`file://${lone}/alone.html`);
  expectThat(made.missing.length === 0 && (await plays(single)), "artifact: the one page plays its recording with nothing beside it");
  await single.close();
  const pieced: Page = await browser.newPage(wide);
  await pieced.route("http://localhost/**", (route) => route.fulfill({ body: "<!DOCTYPE html><body></body>", contentType: "text/html; charset=utf-8" }));
  await pieced.goto("http://localhost/viewer");
  await pieced.evaluate("globalThis.__name = (value) => value");
  await pieced.evaluate((html) => {
    const read = new DOMParser().parseFromString(html, "text/html");
    document.head.innerHTML = read.head.innerHTML;
    for (const node of [...read.body.childNodes]) {
      if (node.nodeName !== "SCRIPT") {
        document.body.append(document.importNode(node, true));
        continue;
      }
      const script = document.createElement("script");
      for (const { name, value } of (node as Element).attributes) script.setAttribute(name, value);
      script.textContent = node.textContent;
      document.body.append(script);
    }
  }, made.html);
  expectThat(await plays(pieced), "artifact: it plays in a viewer that puts the page together piece by piece");
  await pieced.close();
  // A chat's preview of an HTML file runs its script and refuses it any <video>. The recording is drawn instead.
  const refused: Page = await browser.newPage(wide);
  const rules = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:";
  await refused.route("http://localhost/**", (route) =>
    route.fulfill(
      new URL(route.request().url()).pathname === "/page"
        ? { body: made.html, contentType: "text/html; charset=utf-8", headers: { "content-security-policy": rules } }
        : { body: '<!DOCTYPE html><iframe sandbox="allow-scripts" src="/page" style="width:1400px;height:860px"></iframe>', contentType: "text/html" },
    ),
  );
  await refused.goto("http://localhost/viewer");
  const inside = refused.frameLocator("iframe");
  await inside.getByRole("button", { name: /Play \d/ }).first().click();
  const drawnOn: Locator = inside.locator(".shell.current canvas.film:not([hidden])").first();
  const lit = (): Promise<number> =>
    drawnOn.evaluate((canvas) => ((canvas as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, (canvas as HTMLCanvasElement).width, (canvas as HTMLCanvasElement).height).data.some((byte, at) => at % 4 !== 3 && byte > 40) ? (canvas as unknown as HTMLVideoElement).currentTime : -1));
  await drawnOn.waitFor({ timeout: 8000 });
  await refused.waitForTimeout(1500);
  const early: number = await lit();
  await refused.waitForTimeout(3500);
  expectThat(early >= 0 && (await lit()) > early, "artifact: where a <video> is refused, the recording is drawn and plays on");
  await refused.close();
} finally {
  await browser.close();
}

if (failures.length > 0) {
  process.stderr.write(`${failures.length} player check(s) failed.\n`);
  process.exitCode = 1;
}
