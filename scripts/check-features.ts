import { chromium, type Locator, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { clockOf, inVideo } from "../src/clock.js";
import { exportPageOf, recordingOf } from "../src/export.js";
import type { ProofEvent, ProofRun, ProvenFlow } from "../src/types.js";
import { planted } from "./faults.js";
import { newestIn } from "../src/runs.js";

/**
 * What the player and the export must do with the self-test's proofs, one check for each thing that
 * once broke without anyone noticing. `npm run planted` breaks each on purpose to see them fail.
 */
const out: string = fileURLToPath(new URL("../out/", import.meta.url));
const latest: string | undefined = process.env.PROOF_CHECKED ?? newestIn(out);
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
  return page;
}

/** Shows a proof, picked from the list as a reader picks it: one is on the page at a time. */
async function show(page: Page, name: string): Promise<void> {
  await page.locator("#topbar .all").click();
  await page.locator("dialog").getByRole("button", { name }).first().click();
}

async function sectionOf(page: Page, flow: ProvenFlow): Promise<Locator> {
  await show(page, flow.title);
  return page.locator(".shell.current section", { has: page.locator("h2, h3", { hasText: flow.title }) }).first();
}

type Deck = { time: number; paused: boolean; length: number; holding: unknown; film(time: number): number; seen(film: number): number };

/** Stops the player at a moment of its own clock. */
async function seek(section: Locator, to: number): Promise<void> {
  await section.locator(".player").first().evaluate(async (node, time) => {
    const { deck } = node as unknown as { deck: Deck & { pause(): void } };
    deck.pause();
    deck.time = time;
    await new Promise((done) => setTimeout(done, 150));
  }, to);
}

async function deckOf(section: Locator): Promise<{ time: number; paused: boolean; holding: boolean; film: number }> {
  return section.locator(".player").first().evaluate((node) => {
    const { deck } = node as unknown as { deck: Deck };
    return { time: deck.time, paused: deck.paused, holding: Boolean(deck.holding), film: deck.film(deck.time) };
  });
}

/** When the player shows something said. */
function momentOf(flow: ProvenFlow, event: ProofEvent, check?: number): number {
  return clockOf(flow, check).moments[flow.events.indexOf(event)]!;
}

/** The names of the server's work in each step, as the run says it and as a list on screen says it. */
function rowsOf(flow: ProvenFlow, step: number): string[] {
  return flow.trail.filter((row) => row.step === step && row.matched !== "time").map((row) => row.name).sort();
}

async function checkPlayer(): Promise<void> {
  const page: Page = await player();
  await page.keyboard.press("f");
  expectThat((await page.locator(".shell:visible").count()) === 1 && (await page.locator("#spread").count()) === 0, "player: one proof is on the page at a time, and nothing puts them all on one");

  const signIn: ProvenFlow = flowOf("01-");
  const first: Locator = await sectionOf(page, signIn);
  await first.scrollIntoViewIfNeeded();
  const check = signIn.events.filter((event) => event.kind === "check").at(-1)!;
  await page.waitForFunction(() => [...document.querySelectorAll("video")].some((video) => video.readyState > 1));
  await seek(first, momentOf(signIn, check) - 0.15);
  await page.keyboard.press("Space");
  await page.waitForTimeout(100);
  expectThat(!(await deckOf(first)).paused, "player: Space plays");
  await page.waitForTimeout(700);
  const held = await deckOf(first);
  await page.waitForTimeout(300);
  const still = await deckOf(first);
  expectThat(held.holding && still.film === held.film && still.time > held.time, "player: it stands still at a check, and its clock goes on");
  await page.keyboard.press("Space");
  expectThat((await deckOf(first)).paused, "player: Space pauses");

  await first.locator(".fold").evaluateAll((all) => all.forEach((each) => ((each as HTMLDetailsElement).open = true)));
  const steps: string[] = signIn.events.filter((event) => event.kind === "step").map((event) => event.text);
  let right = true;
  for (const [step, text] of steps.entries()) {
    const box: Locator = first.locator(".step", { has: page.locator(".head", { hasText: text }) }).first();
    const names: string[] = (await box.locator(".r .name").allTextContents()).map((each) => each.split(" · ")[0]!.trim()).sort();
    if (JSON.stringify(names) !== JSON.stringify(rowsOf(signIn, step))) right = false;
  }
  expectThat(right, "player: each step lists the server's work of that step");

  const notYet: ProvenFlow = flowOf("06-");
  const failing: Locator = await sectionOf(page, notYet);
  await failing.scrollIntoViewIfNeeded();
  const failed = notYet.events.find((event) => event.kind === "fail")!;
  await seek(failing, momentOf(notYet, failed) + 0.05);
  expectThat((await failing.locator(".step.fail").count()) === 1, "player: the step that failed is marked");
  await failing.getByRole("button", { name: "Settings" }).click();
  await failing.getByRole("switch", { name: "Minor", exact: true }).click();
  expectThat((await failing.locator(".mk.fail").count()) === 1 && (await failing.locator(".ev.fail").count()) === 1, "player: the severity filter never hides a failed check");

  const crew: ProvenFlow = flowOf("04-");
  const two: Locator = await sectionOf(page, crew);
  await two.scrollIntoViewIfNeeded();
  const whoAt = async (event: ProofEvent): Promise<number> => {
    await seek(two, momentOf(crew, event) + 0.02);
    return two.locator(".reel").evaluate((reel) => [...reel.querySelectorAll("video")].findIndex((video) => !video.hidden));
  };
  const graces: number = crew.clips!.findIndex((clip) => clip.actor === "grace");
  const hers = crew.events.find((event) => event.kind === "check" && event.page === graces)!;
  const theirs = crew.events.find((event) => event.kind === "check" && event.page !== graces)!;
  expectThat((await whoAt(theirs)) === theirs.page && (await whoAt(hers)) === graces, "player: each check is shown over the recording of its own person");

  // Every picture is inside the one file: in the tooltips, the comparison and the page maps.
  expectThat(run.flows.flatMap((flow) => flow.events).every((event) => event.shot !== undefined), "record: every moment has its picture");
  const broken: string[] = await page.evaluate(() => {
    const wanted = new Set([...document.getElementById("run")!.textContent!.matchAll(/"shot":\s*"([^"]+)"/g)].map((each) => each[1]!));
    const inside = (JSON.parse(document.getElementById("about")!.textContent!) as { pictures: Record<string, number> }).pictures;
    return [...wanted].filter((file) => inside[file] === undefined);
  });
  expectThat(broken.length === 0, "player: the file alone has every picture");
  await show(page, run.flows.find((flow) => flow.scenario)!.scenario!.group);
  const group: Locator = page.locator(".shell.current section.claim");
  await group.getByRole("tab", { name: "Compare all" }).click();
  await page.waitForTimeout(200);
  expectThat((await group.locator(".compare > .steps img").evaluateAll((all) => all.filter((image) => (image as HTMLImageElement).naturalWidth > 0).length)) === 4, "player: the comparison has its pictures without the folder");
  await show(page, crew.title);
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
      .evaluate(async ([film, seen]) => {
        await window.show(film!, seen!);
        return [...document.querySelectorAll("#rows .r > span:nth-child(2)")].map((each) => each.textContent!.split(" · ")[0]!.trim());
      }, [event.at + 0.02, momentOf(signIn, event, inVideo) + 0.02])
      .catch(() => ["it broke"]);
    if (JSON.stringify(names.sort()) !== JSON.stringify(rowsOf(signIn, step).slice(0, 8))) right = false;
  }
  expectThat(right, "export: each step shows the server's work of that step");
  await page.close();

  const notYet: ProvenFlow = flowOf("06-");
  const failing: Page = await open(notYet);
  const failed = notYet.events.find((event) => event.kind === "fail")!;
  const reason = async (after: number): Promise<string> => {
    await failing.evaluate(([film, seen]) => window.show(film!, seen!), [failed.at + after, momentOf(notYet, failed, inVideo) + after]);
    return failing.locator("#error").evaluate((box) => ((box as HTMLElement).hidden ? "" : (box.textContent ?? "")));
  };
  expectThat((await reason(-0.1)) === "" && (await reason(0.05)).includes('Saw "Ada".'), "export: it says why, from the moment it failed");
  await failing.close();
}

try {
  await Promise.all([checkPlayer(), checkExport()]);
} catch (error) {
  expectThat(false, `it can be used at all (${String(error).split("\n").slice(0, 4).join(" ")})`);
} finally {
  await browser.close();
}
if (failures.length > 0) {
  process.stderr.write(`${failures.length} feature check(s) failed.\n`);
  process.exitCode = 1;
}
