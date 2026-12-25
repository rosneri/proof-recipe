import { chromium, type Locator, type Page } from "@playwright/test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { exportPageOf, recordingOf } from "../src/export.js";
import type { ProofRun, ProvenFlow } from "../src/types.js";
import { planted } from "./faults.js";

/**
 * What the player and the export must do with the self-test's proofs, one check for each thing that
 * once broke without anyone noticing. `npm run planted` breaks each on purpose to see them fail.
 */
const out: string = fileURLToPath(new URL("../out/", import.meta.url));
const latest: string | undefined = process.env.PROOF_CHECKED ?? readdirSync(out).sort().at(-1);
if (!latest || !existsSync(`${out}${latest}/index.html`)) throw new Error("No player in out/: run the selftest first.");
const folder = `${out}${latest}`;
const run = JSON.parse(readFileSync(`${folder}/run.json`, "utf8")) as ProofRun;
const flowOf = (file: string): ProvenFlow => {
  const found: ProvenFlow | undefined = run.flows.find((flow) => flow.flow.startsWith(file) && flow.verdict !== "skipped");
  if (!found) throw new Error(`The self-test has no ${file} proof.`);
  return found;
};

const failures: string[] = [];
function expectThat(ok: boolean, what: string): void {
  process.stdout.write(`${ok ? "ok  " : "FAIL"} ${what}\n`);
  if (!ok) failures.push(what);
}

const executablePath: string | undefined = process.env.PROOF_CHROMIUM;
const browser = await chromium.launch(executablePath ? { executablePath } : {});

/** The player from its one file alone, away from its folder, as someone receives it. */
async function player(): Promise<Page> {
  const page: Page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  page.on("pageerror", (error) => expectThat(false, `player: no error in its script (${error.message})`));
  const html: string = planted(readFileSync(`${folder}/index.html`, "utf8"), "player");
  await page.route("http://player.test/**", (route) => (route.request().url() === "http://player.test/" ? route.fulfill({ contentType: "text/html", body: html }) : route.fulfill({ status: 404 })));
  await page.goto("http://player.test/");
  await page.locator("#exitfocus").click();
  return page;
}

function sectionOf(page: Page, flow: ProvenFlow): Locator {
  return page.locator("#flows section", { has: page.locator("h2, h3", { hasText: flow.title }) }).first();
}

async function seek(section: Locator, at: number): Promise<void> {
  await section.locator(".reel").evaluate(async (reel, to) => {
    const clip = reel as HTMLVideoElement;
    clip.pause();
    clip.currentTime = to;
    await new Promise((done) => setTimeout(done, 150));
  }, at);
}

/** The names of the server's work in each step, as the run says it and as a list on screen says it. */
function rowsOf(flow: ProvenFlow, step: number): string[] {
  return flow.trail.filter((row) => row.step === step && row.matched !== "time").map((row) => row.name).sort();
}

async function checkPlayer(): Promise<void> {
  const page: Page = await player();

  const signIn: ProvenFlow = flowOf("01-");
  const first: Locator = sectionOf(page, signIn);
  await first.scrollIntoViewIfNeeded();
  const check = signIn.events.filter((event) => event.kind === "check").at(-1)!;
  await seek(first, check.at - 0.2);
  await first.locator(".player").focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(200);
  const playing = await first.locator(".reel").evaluate((reel) => ({ rate: (reel as HTMLVideoElement).playbackRate, paused: (reel as HTMLVideoElement).paused }));
  expectThat(!playing.paused, "player: Space plays");
  expectThat(playing.rate < 1, "player: it slows down at a check");
  await page.keyboard.press("Space");
  expectThat(await first.locator(".reel").evaluate((reel) => (reel as HTMLVideoElement).paused), "player: Space pauses");

  for (const fold of await first.locator(".fold").all()) await fold.click().catch(() => undefined);
  const steps: string[] = signIn.events.filter((event) => event.kind === "step").map((event) => event.text);
  let right = true;
  for (const [step, text] of steps.entries()) {
    const box: Locator = first.locator(".step", { has: page.locator(".head", { hasText: text }) }).first();
    const names: string[] = (await box.locator(".r > span:nth-child(2)").allInnerTexts()).map((each) => each.trim()).sort();
    if (JSON.stringify(names) !== JSON.stringify(rowsOf(signIn, step))) right = false;
  }
  expectThat(right, "player: each step lists the server's work of that step");

  const notYet: ProvenFlow = flowOf("06-");
  const failing: Locator = sectionOf(page, notYet);
  await failing.scrollIntoViewIfNeeded();
  const failed = notYet.events.find((event) => event.kind === "fail")!;
  await seek(failing, failed.at + 0.05);
  expectThat((await failing.locator(".step.fail").count()) === 1, "player: the step that failed is marked");
  await failing.getByRole("button", { name: "Minor", exact: true }).click();
  expectThat((await failing.locator(".mk.fail").count()) === 1 && (await failing.locator(".ev.fail").count()) === 1, "player: the severity filter never hides a failed check");

  const crew: ProvenFlow = flowOf("04-");
  const two: Locator = sectionOf(page, crew);
  await two.scrollIntoViewIfNeeded();
  const whoAt = async (at: number): Promise<number> => {
    await seek(two, at);
    return two.locator(".reel").evaluate((reel) => [...reel.querySelectorAll("video")].findIndex((video) => !video.hidden));
  };
  const graces: number = crew.clips!.findIndex((clip) => clip.actor === "grace");
  const hers = crew.events.find((event) => event.kind === "check" && event.page === graces)!;
  const theirs = crew.events.find((event) => event.kind === "check" && event.page !== graces)!;
  expectThat((await whoAt(theirs.at + 0.02)) === theirs.page && (await whoAt(hers.at + 0.02)) === graces, "player: each check is shown over the recording of its own person");

  // Every picture is inside the one file: in the tooltips, the comparison and the page maps.
  expectThat(run.flows.flatMap((flow) => flow.events).every((event) => event.shot !== undefined), "record: every moment has its picture");
  const broken: string[] = await page.evaluate(() => {
    const wanted = new Set([...document.getElementById("run")!.textContent!.matchAll(/"shot":\s*"([^"]+)"/g)].map((each) => each[1]!));
    const inside = JSON.parse(document.getElementById("pictures")!.textContent!) as Record<string, number>;
    return [...wanted].filter((file) => inside[file] === undefined);
  });
  expectThat(broken.length === 0, "player: the file alone has every picture");
  const group: Locator = page.locator("#flows section.group").first();
  await group.scrollIntoViewIfNeeded();
  await group.getByRole("tab", { name: "Compare all" }).click();
  await page.waitForTimeout(200);
  expectThat((await group.locator(".col img").evaluateAll((all) => all.filter((image) => (image as HTMLImageElement).naturalWidth > 0).length)) === 3, "player: the comparison has its pictures without the folder");
  await two.locator(".mk.check").first().hover();
  expectThat(await two.locator(".tip img").evaluate((image) => (image as HTMLImageElement).decode().then(() => true, () => false)), "player: a mark's tooltip has its picture without the folder");

  const carries: string = (await page.locator(".carries").textContent()) ?? "";
  expectThat(carries.includes("Masked: recovery code") && carries.includes("Signed in:") && carries.includes("No known secrets found in the text"), "player: it says what the file carries");
  await page.close();
}

async function checkExport(): Promise<void> {
  const open = async (flow: ProvenFlow): Promise<Page> => {
    const page: Page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    page.on("pageerror", (error) => expectThat(false, `export: no error in its script (${error.message})`));
    await page.route("http://localhost/**", (route) => {
      const path: string = new URL(route.request().url()).pathname;
      if (!path.startsWith("/film/")) return route.fulfill({ body: planted(exportPageOf(flow), "export"), contentType: "text/html; charset=utf-8" });
      return route.fulfill({ body: Buffer.from(recordingOf(folder, decodeURIComponent(path.slice(6))) ?? ""), contentType: "video/webm" });
    });
    await page.goto("http://localhost/export");
    await page.evaluate(() => window.ready);
    return page;
  };

  const signIn: ProvenFlow = flowOf("01-");
  const page: Page = await open(signIn);
  const steps = signIn.events.filter((event) => event.kind === "step");
  let right = true;
  for (const [step, event] of steps.entries()) {
    const names: string[] = await page
      .evaluate(async (at) => {
        await window.show(at);
        return [...document.querySelectorAll("#rows .r > span:nth-child(2)")].map((each) => each.textContent!.split(" · ")[0]!.trim());
      }, event.at + 0.02)
      .catch(() => ["it broke"]);
    if (JSON.stringify(names.sort()) !== JSON.stringify(rowsOf(signIn, step).slice(0, 8))) right = false;
  }
  expectThat(right, "export: each step shows the server's work of that step");
  await page.close();

  const notYet: ProvenFlow = flowOf("06-");
  const failing: Page = await open(notYet);
  const failed = notYet.events.find((event) => event.kind === "fail")!;
  const reason = async (at: number): Promise<string> => {
    await failing.evaluate((to) => window.show(to), at);
    return failing.locator("#error").evaluate((box) => ((box as HTMLElement).hidden ? "" : (box.textContent ?? "")));
  };
  expectThat((await reason(failed.at - 0.1)) === "" && (await reason(failed.at + 0.05)).includes('Saw "Ada".'), "export: it says why, from the moment it failed");
  await failing.close();
}

try {
  await Promise.all([checkPlayer(), checkExport()]);
} catch (error) {
  expectThat(false, `it can be used at all (${String(error).split("\n")[0]})`);
} finally {
  await browser.close();
}
if (failures.length > 0) {
  process.stderr.write(`${failures.length} feature check(s) failed.\n`);
  process.exitCode = 1;
}
